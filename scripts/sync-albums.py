"""Refresh photo URLs from every published, publicly shared Google Photos album."""
import json, re, urllib.request, urllib.parse, datetime, pathlib, hashlib
from concurrent.futures import ThreadPoolExecutor

ENDPOINT='https://script.google.com/macros/s/AKfycbzjr5W4VmHRPsgZSB4GfAY0LkljHl4j_lQgJ2mv-H5ZzypNu2llXxQ0gYNIDU70B150/exec'
HEADERS={'User-Agent':'MBA83-85-album-reader/1.0'}
MAX_BYTES=20*1024*1024
GOOGLE_PHOTOS_HOSTS={'photos.app.goo.gl','photos.google.com','goo.gl'}
ALBUM_FIELDS=('photosUrl','albumUrl','photoAlbumUrl','url')

def read(url, hosts=None):
    with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=45) as response:
        if hosts and urllib.parse.urlparse(response.url).hostname not in hosts:
            raise ValueError('Album redirected outside Google Photos')
        data=response.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES:
            raise ValueError('Response too large')
        return data.decode('utf-8')

def probe_video(base_url):
    """Return basic headers if =dv resolves to a video; otherwise None."""
    try:
        req=urllib.request.Request(base_url+'=dv',headers=HEADERS,method='HEAD')
        with urllib.request.urlopen(req,timeout=12) as response:
            content_type=(response.headers.get('Content-Type') or '').lower()
            disposition=response.headers.get('Content-Disposition') or ''
            if content_type.startswith('video/'):
                return {'contentType':content_type,'disposition':disposition,'url':response.geturl()}
    except Exception:
        return None
    return None

def album_media_types(html):
    """Use album metadata so a failed download probe never turns a video into a photo."""
    result={}
    for match in re.finditer(r"AF_initDataCallback\(\{key: 'ds:1'.*?data:",html,re.S):
        try:
            data,_=json.JSONDecoder().raw_decode(html[match.end():])
            rows=data[1]
        except (ValueError,TypeError,IndexError):
            continue
        if not isinstance(rows,list):
            continue
        for row in rows:
            if not isinstance(row,list) or len(row)<10:
                continue
            image=row[1]
            metadata=row[9]
            if not isinstance(image,list) or not image or not isinstance(image[0],str):
                continue
            if not re.fullmatch(r'https://lh3\.googleusercontent\.com/pw/[A-Za-z0-9_-]+',image[0]):
                continue
            if not isinstance(metadata,dict):
                continue
            result[image[0]]='video' if '76647426' in metadata else 'photo'
    return result

def google_photos_url(item):
    if not isinstance(item,dict):
        return ''
    for field in ALBUM_FIELDS:
        value=item.get(field,'')
        if isinstance(value,str):
            parsed=urllib.parse.urlparse(value)
            if parsed.scheme=='https' and parsed.hostname in GOOGLE_PHOTOS_HOSTS and (parsed.hostname!='goo.gl' or parsed.path.startswith('/photos/')):
                return value
    return ''

def google_photos_links(node):
    if isinstance(node,str):
        if google_photos_url({'url':node}):
            yield node
    elif isinstance(node,dict):
        for value in node.values():
            yield from google_photos_links(value)
    elif isinstance(node,list):
        for value in node:
            yield from google_photos_links(value)

def iter_album_records(node, path='root'):
    """Index all Google Photos links belonging to a published record, including extra links."""
    if isinstance(node,dict):
        item_id=node.get('id')
        primary=google_photos_url(node)
        if item_id:
            for url in dict.fromkeys(google_photos_links(node)):
                if url==primary:
                    yield path,node,url
                else:
                    extra={**node,'id':'ALB-'+hashlib.sha256(url.encode()).hexdigest()[:16],
                           'photosUrl':url,'albumUrl':url}
                    yield path,extra,url
        for key,value in node.items():
            yield from iter_album_records(value,f'{path}.{key}')
    elif isinstance(node,list):
        for index,value in enumerate(node):
            yield from iter_album_records(value,f'{path}[{index}]')

path=pathlib.Path('albums.json')
try:
    previous=json.loads(path.read_text())
except (OSError,ValueError):
    previous={'albums':{}}

records=json.loads(read(ENDPOINT+'?action=publicData'))
if records.get('ok') is not True:
    raise RuntimeError('Published content unavailable; previous cache preserved')

# Reuse known media types; only new assets need a video probe.
known_media={}
for old_album in previous.get('albums',{}).values():
    for media_type in ('photos','videos'):
        for entry in old_album.get(media_type,[]):
            if isinstance(entry,dict) and entry.get('url'):
                known_media[entry['url'].split('=')[0]]='video' if media_type=='videos' else 'photo'

albums={}
seen=set()
for source_path,item,url in iter_album_records(records):
    item_id=str(item['id'])
    if item_id in seen:
        continue
    seen.add(item_id)
    try:
        html=read(url,GOOGLE_PHOTOS_HOSTS)
        html=html.replace('\\u003d','=').replace('\\u0026','&').replace('\\/','/').replace('&amp;','&')
        urls=list(dict.fromkeys(re.findall(r'https://lh3\.googleusercontent\.com/pw/[A-Za-z0-9_-]+',html)))


        media_types=album_media_types(html)
        video_meta={base:{'contentType':'video/mp4','disposition':''} for base in urls if media_types.get(base)=='video' or known_media.get(base)=='video'}
        # Recheck uncertain items, including old entries classified by a failed probe.
        unknown=[base for base in urls if base not in media_types and base not in video_meta]
        with ThreadPoolExecutor(max_workers=6) as pool:
            video_meta.update({base:meta for base,meta in zip(unknown,pool.map(probe_video,unknown)) if meta})

        if not urls:
            raise ValueError('No shared media found')

        media=[]
        photos=[]
        videos=[]
        for base in urls:
            if base in video_meta:
                disposition=video_meta[base].get('disposition','')
                filename_match=re.search(r'filename="?([^";]+)',disposition,re.I)
                entry={
                    'type':'video',
                    'url':base+'=dv',
                    'posterUrl':base+'=w1200-h800',
                    'thumbnailUrl':base+'=w700-h500',
                    'contentType':'video/mp4'
                }
                if filename_match:
                    entry['filename']=filename_match.group(1)
                media.append(entry)
                videos.append(entry)
            else:
                entry={
                    'type':'photo',
                    'url':base+'=w1800-h1400',
                    'thumbnailUrl':base+'=w700-h500'
                }
                media.append(entry)
                photos.append(entry)

        first=media[0]
        cover=first.get('posterUrl') or first.get('thumbnailUrl') or first.get('url')
        albums[item_id]={
            **item,
            'albumSource':source_path,
            'albumUrl':url,
            'coverUrl':cover,
            'media':media,
            'photos':photos,
            'videos':videos
        }
        print(f"Loaded {item_id} ({source_path}): {len(photos)} photos, {len(videos)} videos")
    except Exception as error:
        old=previous.get('albums',{}).get(item_id)
        old_url=(old or {}).get('albumUrl') or google_photos_url(old or {})
        if old and old_url==url:
            albums[item_id]=old
        print(f"Album {item_id} unavailable: {type(error).__name__}")

if albums != previous.get('albums'):
    result={
        'updatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'albums':albums
    }
    path.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
else:
    print('Photo index unchanged')

