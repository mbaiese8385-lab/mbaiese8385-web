"""Refresh photo URLs from every published, publicly shared Google Photos album."""
import json, re, urllib.request, urllib.parse, datetime, pathlib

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

def google_photos_url(item):
    if not isinstance(item,dict):
        return ''
    for field in ALBUM_FIELDS:
        value=item.get(field,'')
        if isinstance(value,str) and urllib.parse.urlparse(value).hostname in GOOGLE_PHOTOS_HOSTS:
            return value
    return ''

def iter_album_records(node, path='root'):
    """Yield every object in publicData that has an ID and a Google Photos album URL."""
    if isinstance(node,dict):
        item_id=node.get('id')
        url=google_photos_url(node)
        if item_id and url:
            yield path,node,url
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

        # Diagnostic: shared Google Photos pages may expose playable video streams
        # through different Google media hosts. Log only host/path candidates.
        video_candidates=list(dict.fromkeys(re.findall(
            r'https://(?:video-downloads\.googleusercontent\.com|[^"\\\\]+\.googlevideo\.com|lh3\.googleusercontent\.com)[^"\\\\<> ]+',
            html
        )))
        playable_candidates=[u for u in video_candidates if ('video' in u.lower() or 'mime=video' in u.lower() or '=dv' in u.lower())]
        print(f"Video candidates {item_id}: {len(playable_candidates)}")
        for candidate in playable_candidates[:20]:
            print("VIDEO_CANDIDATE", candidate[:500])

        video_probe_results=[]
        for base in urls:
            meta=probe_video(base)
            if meta:
                video_probe_results.append((base,meta))
        print(f"VIDEO_PROBE {item_id}: {len(video_probe_results)} of {len(urls)}")
        for base,meta in video_probe_results[:20]:
            print("VIDEO_FOUND", base, meta['contentType'], meta['disposition'][:180])

        if not urls:
            raise ValueError('No shared photographs found')
        albums[item_id]={
            **item,
            'albumSource':source_path,
            'albumUrl':url,
            'coverUrl':urls[0]+'=w1200-h800',
            'photos':[{'url':u+'=w1800-h1400','thumbnailUrl':u+'=w700-h500'} for u in urls]
        }
        print(f"Loaded {item_id} ({source_path}): {len(urls)} photos")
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
