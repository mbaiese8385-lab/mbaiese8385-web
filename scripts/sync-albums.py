"""Refresh photo URLs from published, publicly shared Google Photos albums."""
# Syncs both Madrid and Barcelona lunches.
import json, re, urllib.request, urllib.parse, datetime, pathlib
ENDPOINT='https://script.google.com/macros/s/AKfycbzjr5W4VmHRPsgZSB4GfAY0LkljHl4j_lQgJ2mv-H5ZzypNu2llXxQ0gYNIDU70B150/exec'
HEADERS={'User-Agent':'MBA83-85-album-reader/1.0'}
MAX_BYTES=20*1024*1024

def read(url, hosts=None):
    with urllib.request.urlopen(urllib.request.Request(url,headers=HEADERS),timeout=45) as response:
        if hosts and urllib.parse.urlparse(response.url).hostname not in hosts:
            raise ValueError('Album redirected outside Google Photos')
        data=response.read(MAX_BYTES+1)
        if len(data)>MAX_BYTES: raise ValueError('Response too large')
        return data.decode('utf-8')

path=pathlib.Path('albums.json')
try: previous=json.loads(path.read_text())
except (OSError,ValueError): previous={'albums':{}}
records=json.loads(read(ENDPOINT+'?action=publicData'))
if records.get('ok') is not True: raise RuntimeError('Published content unavailable; previous cache preserved')
albums={}
for city in ('madrid','barcelona'):
    for item in records.get('lunches',{}).get(city,[]):
        url=item.get('url','');host=urllib.parse.urlparse(url).hostname
        if host not in ('photos.app.goo.gl','photos.google.com','goo.gl'): continue
        try:
            html=read(url,{'photos.google.com','photos.app.goo.gl','goo.gl'})
            html=html.replace('\\u003d','=').replace('\\u0026','&').replace('\\/','/').replace('&amp;','&')
            urls=list(dict.fromkeys(re.findall(r'https://lh3\.googleusercontent\.com/pw/[A-Za-z0-9_-]+',html)))
            if not urls: raise ValueError('No shared photographs found')
            albums[item['id']]={**item,'coverUrl':urls[0]+'=w1200-h800','photos':[{'url':u+'=w1800-h1400','thumbnailUrl':u+'=w700-h500'} for u in urls]}
            print(f"Loaded {item['id']}: {len(urls)} photos")
        except Exception as error:
            old=previous.get('albums',{}).get(item['id'])
            if old and old.get('url')==url: albums[item['id']]=old
            print(f"Album {item['id']} unavailable: {type(error).__name__}")
if albums != previous.get('albums'):
    result={'updatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'albums':albums}
    path.write_text(json.dumps(result,ensure_ascii=False,separators=(',',':'))+'\n')
else:
    print('Photo index unchanged')
