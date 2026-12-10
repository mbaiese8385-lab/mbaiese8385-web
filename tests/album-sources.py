import ast, pathlib, hashlib, urllib.parse
source=ast.parse(pathlib.Path('scripts/sync-albums.py').read_text())
keep=[node for node in source.body if isinstance(node,ast.FunctionDef) and node.name in ('google_photos_url','google_photos_links','iter_album_records')]
ns={'urllib':__import__('urllib'),'hashlib':hashlib,'GOOGLE_PHOTOS_HOSTS':{'photos.app.goo.gl','photos.google.com','goo.gl'},'ALBUM_FIELDS':('photosUrl','albumUrl','photoAlbumUrl','url')}
exec(compile(ast.Module(body=keep,type_ignores=[]),'<album-functions>','exec'),ns)
records={'events':[{'id':'E1','photosUrl':'https://photos.app.goo.gl/main','documents':['https://photos.google.com/share/doc?key=one','https://drive.google.com/doc/one'],'videos':['https://goo.gl/photos/movie']},{'id':'E2','photosUrl':'https://photos.app.goo.gl/new'}], 'moments':[{'id':'M1','photosUrl':'https://photos.app.goo.gl/moment'}]}
result=list(ns['iter_album_records'](records));urls=[url for _,_,url in result]
assert len(urls)==5,urls
assert result[0][1]['id']=='E1'
assert set(urls)=={'https://photos.app.goo.gl/main','https://photos.google.com/share/doc?key=one','https://goo.gl/photos/movie','https://photos.app.goo.gl/new','https://photos.app.goo.gl/moment'}
assert ns['google_photos_url']({'url':'https://goo.gl/unrelated'})==''
assert ns['google_photos_url']({'url':'ftp://photos.google.com/share/one'})==''
print('PASS: albums discovered in every published record and in extra Photos links; unrelated and unsafe URLs excluded.')
