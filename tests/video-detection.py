import ast,json,pathlib,re
source=ast.parse(pathlib.Path('scripts/sync-albums.py').read_text())
functions=[n for n in source.body if isinstance(n,ast.FunctionDef) and n.name=='album_media_types']
ns={'json':json,'re':re};exec(compile(ast.Module(body=functions,type_ignores=[]),'<video-detection>','exec'),ns)
def row(name,video):
 return [name,['https://lh3.googleusercontent.com/pw/'+name],None,None,None,None,None,None,2,{'76647426':[24760]} if video else {'15':648}]
rows=[row('VIDEO0',True),row('VIDEO1',True),row('PHOTO',False)]
html="AF_initDataCallback({key: 'ds:1', hash: '2', data:"+json.dumps([None,rows])+", sideChannel: {}});"
types=ns['album_media_types'](html)
assert types['https://lh3.googleusercontent.com/pw/VIDEO0']=='video'
assert types['https://lh3.googleusercontent.com/pw/VIDEO1']=='video'
assert types['https://lh3.googleusercontent.com/pw/PHOTO']=='photo'
assert ns['album_media_types']('broken data')=={}
print('PASS: album metadata distinguishes videos from photos without relying on download probes.')
