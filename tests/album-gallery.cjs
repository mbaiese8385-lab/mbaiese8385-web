const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context={window:{addEventListener(){},matchMedia:()=>({matches:false})},navigator:{userAgent:'test'},localStorage:{getItem:()=>null},document:{querySelector(){return null},addEventListener(){}},location:{hash:'#madrid'},Map,URL,URLSearchParams,setTimeout,clearTimeout,setInterval(){},console};
vm.createContext(context);vm.runInContext(fs.readFileSync('data.js','utf8'),context);
let source=fs.readFileSync('app.js','utf8');source=source.replace(/\}\)\(\);\s*$/,'window.testAPI={lunches,lunchGallery,lunchYearLabel,lunchAlbumCache,setData:d=>remoteData=d};})();');vm.runInContext(source,context);
const api=context.window.testAPI;api.setData({lunches:{madrid:[{id:'COM-1',year:'2026',title:{es:'Comida de Madrid'},url:'https://photos.app.goo.gl/example'}],barcelona:[]}});
assert.equal(api.lunchYearLabel({year:'2023-'}),'2023 y anteriores');
assert.match(api.lunches('madrid'),/href="#album\/madrid\/COM-1"/);assert.doesNotMatch(api.lunches('madrid'),/target="_blank"/);
api.lunchAlbumCache.set('COM-1',{coverUrl:'https://lh3.googleusercontent.com/pw/COVER',url:'https://photos.app.goo.gl/example',photos:[{url:'https://lh3.googleusercontent.com/pw/ONE'},{url:'https://lh3.googleusercontent.com/pw/TWO'}]});
assert.match(api.lunches('madrid'),/src="https:\/\/lh3.googleusercontent.com\/pw\/COVER"/);
const gallery=api.lunchGallery('album/madrid/COM-1');assert.equal((gallery.match(/Volver a Madrid/g)||[]).length,2);assert.equal((gallery.match(/data-album-photo=/g)||[]).length,2);assert.doesNotMatch(gallery,/href="https:\/\/photos\.app\.goo\.gl/);
console.log('PASS: automatic cover rendering, internal album navigation and gallery return links');

