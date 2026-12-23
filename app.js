
(() => {
  const C = window.MBA_CONTENT;
  let lang = localStorage.getItem("mba83-lang") || C.meta.defaultLang || "es";
  let deferredPrompt = null;
  let remoteData = null;
  let currentMemoriamItems = [];
  let carouselCleanups = [];
  const ADMIN_DEVICE_KEY = "mba83-admin-device";
  const ADMIN_URL = "https://docs.google.com/spreadsheets/d/11tNz5exGYpiwVmcJuMCGclZHqrlamjI5hxnUK2N804w/edit?authuser=mba.iese.83.85%40gmail.com";

  function activateAdminDeviceFromUrl(){
    const url = new URL(window.location.href);
    if(url.searchParams.get("mbaAdmin")==="1"){
      localStorage.setItem(ADMIN_DEVICE_KEY,"1");
      url.searchParams.delete("mbaAdmin");
      history.replaceState(null,"",url.pathname + (url.search ? url.search : "") + url.hash);
    }
  }

  function isAdminDevice(){
    return localStorage.getItem(ADMIN_DEVICE_KEY)==="1";
  }

  const $ = (s, el=document) => el.querySelector(s);
  const $$ = (s, el=document) => [...el.querySelectorAll(s)];
  const t = (key) => C.copy[lang][key] || key;

  function escapeHtml(value){
    return String(value ?? "").replace(/[&<>"']/g, ch => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"
    })[ch]);
  }

  function siteText(key,field,fallback=""){
    const value=remoteData?.siteTexts?.[key]?.[field]?.[lang];
    return typeof value==="string" ? value : fallback;
  }
  function commentHtml(value){return value ? `<p>${escapeHtml(value).replace(/\n/g,"<br>")}</p>` : "";}

  const lunchAlbumCache = new Map();
  const lunchAlbumPending = new Map();
  const lunchAlbumErrors = new Map();
  let lunchAlbumIndex = null;
  let requestSequence = 0;

  function requestPublicData(params, timeoutMs=20000){
    const endpoint=C.meta.publicDataEndpoint;
    if(!endpoint) return Promise.resolve(null);
    return new Promise(resolve=>{
      const callbackName="__mbaPublicData_"+Date.now()+"_"+(++requestSequence);
      const script=document.createElement("script");
      let settled=false;
      const timeout=setTimeout(()=>finish(null),timeoutMs);
      function finish(data){
        if(settled)return;settled=true;clearTimeout(timeout);
        // A late Apps Script reply is harmless after a timeout.
        window[callbackName]=()=>{};
        setTimeout(()=>{try{delete window[callbackName]}catch(e){}},60000);
        script.remove();resolve(data||null);
      }
      window[callbackName]=finish;
      script.onerror=()=>finish(null);
      const query=new URLSearchParams({...params,callback:callbackName,_:String(Date.now())});
      script.src=endpoint+(endpoint.includes("?")?"&":"?")+query;
      document.head.appendChild(script);
    });
  }
  function loadPublicData(){return requestPublicData({action:"publicData"},12000);}
  function albumIndexUrls(){
    return [
      new URL("albums.json?_="+Date.now(),window.location.href).href,
      "https://raw.githubusercontent.com/mbaiese8385-lab/mbaiese8385-web/main/albums.json?_="+Date.now()
    ];
  }
  async function fetchFreshestAlbumIndex(){
    const results=await Promise.all(albumIndexUrls().map(async url=>{
      try{
        const response=await fetch(url,{cache:"no-store"});
        if(!response.ok)return null;
        const index=await response.json();
        return index && index.albums ? index : null;
      }catch(e){return null}
    }));
    const valid=results.filter(Boolean);
    if(!valid.length)throw new Error("PHOTO_INDEX_PENDING");
    valid.sort((a,b)=>Date.parse(b.updatedAt||0)-Date.parse(a.updatedAt||0));
    return valid[0];
  }
  async function loadAlbumIndex(force=false){
    if(lunchAlbumIndex && !force) return lunchAlbumIndex;
    lunchAlbumIndex=await fetchFreshestAlbumIndex();
    return lunchAlbumIndex;
  }
  function albumForItem(item){
    if(!item?.id || !lunchAlbumIndex?.albums) return null;
    return lunchAlbumIndex.albums[item.id] || null;
  }
  function enrichWithAlbum(item){
    const album=albumForItem(item);
    if(!album) return item;
    // Published selections belong to the card; the album index supplies the full gallery.
    const selectedPhotos=Array.isArray(item.photos) ? item.photos.filter(photo=>photo?.url) : [];
    const selectedMedia=Array.isArray(item.media) ? item.media.filter(entry=>entry && (entry.url||entry.thumbnailUrl||entry.posterUrl)) : [];
    const cardMedia=selectedMedia.length ? selectedMedia
      : selectedPhotos.length ? selectedPhotos.map(photo=>({...photo,type:"photo"}))
      : item.coverUrl ? [{type:"photo",url:item.coverUrl,primary:true}]
      : albumMedia(album);
    return {
      ...item,
      coverUrl:item.coverUrl || album.coverUrl || "",
      photos:selectedPhotos.length ? selectedPhotos : (album.photos||[]),
      videos:Array.isArray(album.videos) ? album.videos : (item.videos||[]),
      media:cardMedia,
      albumUrl:album.albumUrl || album.url || item.albumUrl || item.photosUrl || item.url || ""
    };
  }
  function albumMedia(album){
    const entry=value=>typeof value==="string"?{url:value}:value||{};
    const key=value=>{const url=String(entry(value).url||"");return /^https:\/\/lh\d+\.googleusercontent\.com\//i.test(url)?url.replace(/=[^/]*$/,""):url;};
    const knownVideos=new Map((album?.videos||[]).map(value=>[key(value),entry(value)]));
    const candidates=[...(album?.media?.length?album.media:album?.photos||[]),...(album?.videos||[])];
    const result=[],seen=new Set();
    candidates.forEach(value=>{
      const original=entry(value),identity=key(original);
      if(!identity||seen.has(identity))return;
      const known=knownVideos.get(identity),item={...original,...known};
      const video=!!known||item.type==="video"||String(item.contentType||"").startsWith("video/")||/(?:=dv(?:$|[?&])|\.(?:mp4|mov|webm|m4v)(?:$|[?#]))/i.test(item.url||"");
      result.push({...item,type:video?"video":"photo"});seen.add(identity);
    });
    return result;
  }
  function findAlbumForLunch(index,id){
    const albums=Object.values(index?.albums||{});
    let album=index?.albums?.[id];
    if(album) return album;
    const identity=lunchIdentity(id);
    if(!identity) return null;
    return albums.find(candidate =>
      String(candidate?.city||"").trim().toLowerCase()===identity.city &&
      String(candidate?.year||candidate?.date||"").trim()===identity.year
    )||null;
  }
  async function refreshPublishedAlbums(){
    await refreshVisiblePhotoAlbum();
    try{
      const previousUpdatedAt=lunchAlbumIndex?.updatedAt||"";
      const index=await loadAlbumIndex(true);
      if(index.updatedAt===previousUpdatedAt)return false;

      lunchAlbumCache.clear();
      photoAlbumErrors.clear();
      lunchAlbumErrors.clear();

      const lunchGroups=remoteData?.lunches||{};
      for(const items of Object.values(lunchGroups)){
        if(!Array.isArray(items))continue;
        for(const item of items){
          const id=String(item.id||"");
          if(!id)continue;
          const album=findAlbumForLunch(index,id)||index.albums?.[id];
          if(albumMedia(album).length){
            lunchAlbumCache.set(id,album);
          }
        }
      }

      render();
      return true;
    }catch(e){
      return false;
    }
  }

  async function primePublishedAlbums(){
    const index=await loadAlbumIndex();

    // Keep lunch routes fast and backwards compatible.
    const lunchGroups=remoteData?.lunches||{};
    for(const items of Object.values(lunchGroups)){
      if(!Array.isArray(items)) continue;
      for(const item of items){
        const id=String(item.id||"");
        if(!id) continue;
        const album=findAlbumForLunch(index,id) || index.albums?.[id];
        if(albumMedia(album).length){
          lunchAlbumCache.set(id,album);
          lunchAlbumErrors.delete(id);
        }
      }
    }
  }
  function lunchIdentity(id){
    for(const city of ["madrid","barcelona"]){
      const item=lunchItems(city).find(x=>String(x.id||"")===String(id||""));
      if(item){
        return {
          city,
          year:String(item.year||item.date||"").trim()
        };
      }
    }
    return null;
  }
  function loadLunchAlbum(id){
    if(lunchAlbumCache.has(id))return Promise.resolve(lunchAlbumCache.get(id));
    if(lunchAlbumPending.has(id))return lunchAlbumPending.get(id);
    const pending=loadAlbumIndex()
    .then(index=>{
      const album=findAlbumForLunch(index,id);
      if(!albumMedia(album).length)throw new Error("PHOTO_INDEX_PENDING");
      lunchAlbumCache.set(id,album);lunchAlbumErrors.delete(id);return album;
    }).catch(async()=>{
      const item=[...lunchItems("madrid"),...lunchItems("barcelona")].find(entry=>String(entry.id)===String(id));
      const url=item?.url||item?.photosUrl;
      const album=isGooglePhotosUrl(url)?await loadPhotoAlbum(url):null;
      if(albumMedia(album).length){lunchAlbumCache.set(id,album);lunchAlbumErrors.delete(id);return album;}
      const error=new Error(lang==="es"?"No se han podido cargar las fotos. Vuelve a intentarlo.":"The photos could not be loaded. Please try again.");
      lunchAlbumErrors.set(id,error.message);throw error;
    }).finally(()=>lunchAlbumPending.delete(id));
    lunchAlbumPending.set(id,pending);return pending;
  }

  function logo(srcClass=""){
    return `<img class="${srcClass}" src="assets/mba83-85-fam-logo.png" alt="MBA 83-85 fam">`;
  }

  function header(){
    const nav = C.nav[lang].map(([route,label]) =>
      `<a class="nav-link" data-route="${route}" href="#${route}">${escapeHtml(siteText(route,"title",label))}</a>`
    ).join("");
    return `
      <header class="site-header">
        <div class="container header-inner">
          <a href="#home" class="brand-mini">${logo()}<strong>MBA 83-85 fam</strong></a>
          <nav class="desktop-nav">${nav}</nav>
          <div class="header-actions">
            <button id="installBtn" class="install-btn" aria-label="${t("install")}">${t("install")}</button>
            <div class="lang-switch" aria-label="Language">
              <button data-lang="es" class="${lang==="es"?"active":""}">ES</button>
              <button data-lang="en" class="${lang==="en"?"active":""}">EN</button>
            </div>
            <button id="menuBtn" class="menu-btn" aria-label="Menu">☰</button>
          </div>
        </div>
        <div id="mobilePanel" class="mobile-panel">
          <div class="container">
            ${C.nav[lang].map(([r,l])=>`<a href="#${r}">${escapeHtml(siteText(r,"title",l))}</a>`).join("")}
            ${isAdminDevice() ? `<a class="admin-edit-link" href="${ADMIN_URL}" target="_blank" rel="noopener">${lang==="es"?"Editar web":"Edit website"}</a>` : ""}
          </div>
        </div>
      </header>`;
  }

  function footer(){
    return `
      <footer class="site-footer">
        <div class="container footer-inner">
          <div class="footer-logo">${logo()}<span>${t("footer")}</span></div>
          <div class="footer-note">© MBA 83-85 fam</div>
        </div>
      </footer>`;
  }

  const homeCards = () => [
    ["madrid2023","2023", lang==="es"?"40 Aniv. Madrid 2023":"40th Anniversary Madrid 2023", lang==="es"?"Recuerdos del encuentro de Madrid.":"Memories from the Madrid gathering."],
    ["anniversary2025","2025", lang==="es"?"40 Aniv. 2025":"40th Anniversary 2025", lang==="es"?"Fotos, vídeos y documentos.":"Photos, videos and documents."],
    ["madrid", lang==="es"?"Comidas Madrid":"Madrid lunches", lang==="es"?"Comidas Madrid":"Madrid lunches", lang==="es"?"Los encuentros de todos los años.":"Gatherings from every year."],
    ["barcelona", lang==="es"?"Comidas Barcelona":"Barcelona lunches", lang==="es"?"Comidas Barcelona":"Barcelona lunches", lang==="es"?"Los encuentros de todos los años.":"Gatherings from every year."],
    ...momentItems().map(item=>{
      const title=momentTitle(item);
      return ["moment-"+item.id,title,title,lang==="es"?"Fotos y recuerdos de este evento.":"Photos and memories from this event."];
    }),
    ["memoriam","In Memoriam","In Memoriam", lang==="es"?"Un espacio para recordar a los compañeros que ya no están con nosotros.":"A space to remember classmates who are no longer with us."],
    ["next","2028 · 2030", lang==="es"?"Próximamente":"Next", lang==="es"?"Las próximas grandes celebraciones.":"The next major reunions."]
  ].map(([route,year,title,desc])=>[route,year,siteText(route,"title",title),siteText(route,"cardComment",desc)]);

  function home(){
    const cards = homeCards().map(([route,year,title,desc]) => `
      <a class="card" href="#${route}">
        <div class="card-media red"><div class="card-year">${escapeHtml(year)}</div></div>
        <div class="card-body"><h3>${escapeHtml(title)}</h3>${commentHtml(desc)}<div class="card-cta">${t("explore")} →</div></div>
      </a>`).join("");
    return `
      <main>
        <section class="hero">
          <div class="container hero-grid">
            ${logo("hero-logo")}
            <div>
              <div class="eyebrow">MBA 83-85 · IESE</div>
              <h1>${t("sharedStory")}</h1>
              <p>${t("intro")}</p>
              <div class="hero-buttons">
                <a class="btn btn-primary" href="#history">${lang==="es"?"Explorar recuerdos":"Explore memories"}</a>
                <a class="btn btn-secondary" href="#next">${lang==="es"?"Ver próximas celebraciones":"See next reunions"}</a>
                ${isAdminDevice() ? `<a class="btn btn-secondary admin-edit-btn" href="${ADMIN_URL}" target="_blank" rel="noopener">${lang==="es"?"Editar web":"Edit website"}</a>` : ""}
              </div>
            </div>
          </div>
        </section>
        <section class="section soft" id="history">
          <div class="container">
            <div class="section-head"><h2>${lang==="es"?"Nuestra historia":"Our story"}</h2>
              <p>${lang==="es"?"Un archivo vivo de encuentros, fotografías, vídeos y documentos de la promoción.":"A living archive of gatherings, photographs, videos and documents from the class."}</p>
            </div>
            <div class="card-grid">${cards}</div>
          </div>
        </section>
      </main>`;
  }


  function visualPhotoCarousel(item,placeholderHtml,altText){
    item=enrichWithAlbum(item);
    let media = Array.isArray(item?.media) && item.media.length
      ? item.media.filter(m=>m && (m.url||m.thumbnailUrl||m.posterUrl)).slice(0,4)
      : (Array.isArray(item?.photos) ? item.photos.filter(p=>p && p.url).slice(0,4).map(p=>({...p,type:"photo"})) : []);
    if(!media.length && item?.coverUrl){
      media=[{type:"photo",url:item.coverUrl,primary:true}];
    }
    if(!media.length) return `<div class="media-placeholder">${placeholderHtml}</div>`;

    const carouselId = `car-${String(item?.id || Math.random()).replace(/[^A-Za-z0-9_-]/g,"")}`;
    const slides = media.map((m,i)=>{
      if(m.type==="video"){
        const poster=m.posterUrl||m.thumbnailUrl||"";
        return `
          <div class="carousel-slide carousel-video-slide" data-slide="${i}">
            <video class="carousel-video" controls playsinline preload="metadata" poster="${escapeHtml(poster)}" aria-label="${escapeHtml((lang==="es"?"Vídeo":"Video")+" "+(i+1)+": "+(altText||""))}">
              <source src="${escapeHtml(m.url)}" type="${escapeHtml(m.contentType||"video/mp4")}">
            </video>
            <span class="video-badge" aria-hidden="true">▶</span>
          </div>`;
      }
      return `
        <div class="carousel-slide" data-slide="${i}">
          <button type="button" class="carousel-photo-open" aria-haspopup="dialog" aria-label="${lang==="es"?"Ampliar foto":"Enlarge photo"} ${i+1}: ${escapeHtml(altText||"")}">
            <img src="${escapeHtml(m.thumbnailUrl||m.url)}" data-full-src="${escapeHtml(m.url)}" alt="${escapeHtml(altText||"")} ${i+1}" loading="lazy" draggable="false">
          </button>
        </div>`;
    }).join("");

    const dots = media.length>1
      ? `<div class="carousel-dots" aria-label="${lang==="es"?"Posición de la galería":"Gallery position"}">
          ${media.map((m,i)=>`<button type="button" class="carousel-dot ${i===0?"active":""}" data-carousel-dot="${carouselId}" data-index="${i}" aria-label="${m.type==="video"?(lang==="es"?"Vídeo":"Video"):(lang==="es"?"Foto":"Photo")} ${i+1}"></button>`).join("")}
        </div>`
      : "";

    const arrows = media.length>1
      ? `<button type="button" class="carousel-arrow prev" data-carousel-prev="${carouselId}" aria-label="${lang==="es"?"Anterior":"Previous"}">‹</button>
         <button type="button" class="carousel-arrow next" data-carousel-next="${carouselId}" aria-label="${lang==="es"?"Siguiente":"Next"}">›</button>`
      : "";

    return `
      <div class="photo-carousel" id="${carouselId}" data-count="${media.length}" data-photo-title="${escapeHtml(altText||"")}">
        <div class="carousel-track">${slides}</div>
        ${arrows}
        ${dots}
      </div>`;
  }

  function isGooglePhotosUrl(value){
    try{
      const url=new URL(String(value||""));
      return url.protocol==="https:" && (url.hostname==="photos.app.goo.gl" || url.hostname==="photos.google.com" || (url.hostname==="goo.gl" && url.pathname.startsWith("/photos/")));
    }catch(e){return false}
  }
  function normalizedAlbumUrl(value){return String(value||"").split("#")[0].replace(/\/$/,"");}
  function albumSourceUrl(item){
    return [item?.photosUrl,item?.albumUrl,item?.photoAlbumUrl,item?.url].find(isGooglePhotosUrl)||"";
  }
  function photoAlbumRoute(origin,url){return "photos/"+origin+"/"+encodeURIComponent(url);}
  function routeSection(route){
    if(route==="history")return "home";
    if(route.startsWith("moment-"))return "moments";
    return route.startsWith("album/")||route.startsWith("photos/")?route.split("/")[1]:route;
  }
  function historicalEventItems(key){
    const celebrationId=key==="madrid2023"?"MADRID2023":"ANIV2025";
    return remoteData && Array.isArray(remoteData.events)
      ? remoteData.events.filter(x=>x.celebrationId===celebrationId)
      : C.historicalEvents?.[key]||[];
  }
  function photoItemsForOrigin(origin){
    if(origin==="madrid"||origin==="barcelona")return lunchItems(origin);
    if(origin==="madrid2023"||origin==="anniversary2025")return historicalEventItems(origin);
    if(origin.startsWith("moment-"))return momentItems().filter(item=>"moment-"+item.id===origin);
    if(origin==="moments")return momentItems();
    return [];
  }
  function containsPhotoAlbum(node,url){
    if(typeof node==="string")return isGooglePhotosUrl(node)&&normalizedAlbumUrl(node)===normalizedAlbumUrl(url);
    return node && typeof node==="object" && Object.values(node).some(value=>containsPhotoAlbum(value,url));
  }
  const livePhotoAlbums=new Map();
  const photoAlbumCheckedAt=new Map();
  function publishedPhotoAlbum(url){
    return livePhotoAlbums.get(normalizedAlbumUrl(url))||Object.values(lunchAlbumIndex?.albums||{}).find(album=>normalizedAlbumUrl(albumSourceUrl(album))===normalizedAlbumUrl(url))||null;
  }
  const photoAlbumPending=new Map(),photoAlbumErrors=new Map();
  function loadPhotoAlbum(url){
    if(photoAlbumPending.has(url))return photoAlbumPending.get(url);
    const pending=(async()=>{
      if(!isGooglePhotosUrl(url))throw new Error("INVALID_PHOTO_ALBUM");
      try{await loadAlbumIndex(true);}catch(error){/* A live read also works when the scheduled index is unavailable. */}
      const key=normalizedAlbumUrl(url),previous=publishedPhotoAlbum(url);
      if(Date.now()-(photoAlbumCheckedAt.get(key)||0)<60000 && albumMedia(previous).length)return previous;
      const result=await requestPublicData({action:"photoAlbum",url},45000);
      let album=result?.ok===true?result.album:null;
      if(normalizedAlbumUrl(albumSourceUrl(album||{}))!==key||!albumMedia(album).length){
        // Keep the last working gallery if Google Photos is temporarily unavailable.
        if(!albumMedia(previous).length)throw new Error("PHOTO_ALBUM_UNAVAILABLE");
        album=previous;
      }else{
        livePhotoAlbums.set(key,album);
      }
      photoAlbumCheckedAt.set(key,Date.now());
      photoAlbumErrors.delete(url);return album;
    })().catch(()=>{
      photoAlbumErrors.set(url,lang==="es"?"No se han podido cargar las fotos de este álbum. Vuelve a intentarlo.":"This album’s photos could not be loaded. Please try again.");
    }).finally(()=>photoAlbumPending.delete(url));
    photoAlbumPending.set(url,pending);return pending;
  }
  async function refreshVisiblePhotoAlbum(){
    const route=currentRoute(),parts=route.split("/");
    let url="",id="";
    try{
      if(parts[0]==="photos")url=decodeURIComponent(parts.slice(2).join("/"));
      if(parts[0]==="album"){
        id=decodeURIComponent(parts[2]||"");
        url=albumSourceUrl(lunchItems(parts[1]).find(item=>item.id===id));
      }
    }catch(e){return;}
    if(!isGooglePhotosUrl(url))return;
    const before=JSON.stringify(albumMedia(id?lunchAlbumCache.get(id):publishedPhotoAlbum(url)));
    const album=await loadPhotoAlbum(url);
    if(!album)return;
    if(id)lunchAlbumCache.set(id,album);
    if(currentRoute()===route && JSON.stringify(albumMedia(album))!==before)render();
  }
  function photoGallery(route){
    const parts=route.split("/"),origin=parts[1],es=lang==="es";
    const allowed=["home","madrid2023","anniversary2025","madrid","barcelona","moments","memoriam","next","future-madrid2028","future-barcelona2030"];
    const moment=momentItems().find(item=>"moment-"+item.id===origin);
    const back=allowed.includes(origin)||moment?origin:"home";
    let url="";try{url=decodeURIComponent(parts.slice(2).join("/"))}catch(e){}
    const item=photoItemsForOrigin(back).find(item=>containsPhotoAlbum(item,url));
    const album=isGooglePhotosUrl(url)?publishedPhotoAlbum(url):null;
    const title=(moment?momentTitle(moment):"")||(es?item?.name:item?.nameEn||item?.name)||item?.title?.[lang]||item?.title?.es||(typeof item?.title==="string"?item.title:"")||(es?album?.name:album?.nameEn||album?.name)||album?.title?.[lang]||t("gallery");
    const parent=siteText(back,"title",(moment?momentTitle(moment):"")||(C.nav[lang]||[]).find(([key])=>key===back)?.[1]||(es?"Inicio":"Home"));
    const backLabel=(es?"Volver a ":"Back to ")+parent;
    const backLink=`<a class="btn btn-primary" href="#${escapeHtml(back)}">${escapeHtml(backLabel)}</a>`;
    let content;
    if(!isGooglePhotosUrl(url))content=`<p role="alert">${es?"No se ha encontrado este álbum.":"This album could not be found."}</p>`;
    else if(albumMedia(album).length){
      const media=albumMedia(album),photos=media.filter(x=>x.type!=="video"),videos=media.filter(x=>x.type==="video");
      const count=[photos.length?`${photos.length} ${es?(photos.length===1?"foto":"fotos"):(photos.length===1?"photo":"photos")}`:"",videos.length?`${videos.length} ${es?(videos.length===1?"vídeo":"vídeos"):(videos.length===1?"video":"videos")}`:""].filter(Boolean).join(" · ");
      content=`<p class="album-count">${count}${photos.length?(es?" · Pulsa una foto para ampliarla":" · Select a photo to enlarge"):""}</p>
        <div class="lunch-gallery-grid" data-photo-title="${escapeHtml(title)}">${media.map((entry,index)=>entry.type==="video"
          ? `<div class="carousel-slide lunch-gallery-video-wrap"><video class="lunch-gallery-video" controls playsinline preload="metadata" poster="${escapeHtml(entry.posterUrl||entry.thumbnailUrl||"")}" aria-label="${es?"Vídeo":"Video"} ${index+1}"><source src="${escapeHtml(entry.url)}" type="${escapeHtml(entry.contentType||"video/mp4")}"></video><button class="gallery-video-open" type="button" data-album-video="${index}" aria-haspopup="dialog">${es?"Ampliar vídeo":"Enlarge video"}</button></div>`
          : `<div class="carousel-slide"><button class="lunch-gallery-photo carousel-photo-open" type="button" data-album-photo="${index}" aria-haspopup="dialog" aria-label="${es?"Ampliar foto":"Enlarge photo"} ${index+1}"><img src="${escapeHtml(entry.thumbnailUrl||entry.url)}" data-full-src="${escapeHtml(entry.url)}" alt="${escapeHtml(title)} · ${index+1}" loading="lazy" decoding="async"></button></div>`).join("")}</div>`;
    }else if(photoAlbumErrors.has(url))content=`<p role="status">${escapeHtml(photoAlbumErrors.get(url))}</p><button class="btn btn-secondary" type="button" data-photo-album-retry="${escapeHtml(url)}">${es?"Volver a intentar":"Try again"}</button>`;
    else content=`<p class="album-loading" role="status" data-photo-album-load="${escapeHtml(url)}">${es?"Cargando las fotografías del álbum…":"Loading the album photographs…"}</p>`;
    return `<main class="lunch-album-page"><div class="album-toolbar"><div class="container">${backLink}<span>${escapeHtml(title)}</span></div></div><section class="section"><div class="container"><h1>${escapeHtml(title)}</h1>${content}<div class="album-bottom">${backLink}</div></div></section></main>`;
  }
  function initPhotoAlbumUI(){
    refreshVisiblePhotoAlbum();
    const origin=routeSection(currentRoute());
    // Every Google Photos link, including links added in future sections, stays in the app.
    $$("a[href]").forEach(link=>{
      const url=link.getAttribute("href");
      if(!isGooglePhotosUrl(url))return;
      link.setAttribute("href","#"+photoAlbumRoute(origin,url));
      link.removeAttribute("target");link.removeAttribute("rel");
    });
    const loader=$("[data-photo-album-load]");
    if(loader){const route=currentRoute();loadPhotoAlbum(loader.dataset.photoAlbumLoad).finally(()=>{if(currentRoute()===route)render()});}
    $$("[data-photo-album-retry]").forEach(button=>button.addEventListener("click",()=>{photoAlbumErrors.delete(button.dataset.photoAlbumRetry);render()}));
  }

  function historical(key){
    const item = C.historical[key];
    const events=historicalEventItems(key);

    function linkButton(url,label){
      if(!url || url==="#pending") return `<span class="event-link disabled">${label} · ${t("pending")}</span>`;
      return `<a class="event-link" href="${escapeHtml(isGooglePhotosUrl(url)?"#"+photoAlbumRoute(key,url):url)}"${isGooglePhotosUrl(url)?"":' target="_blank" rel="noopener"'}>${label} →</a>`;
    }

    function multiLinks(items,label){
      if(!Array.isArray(items) || !items.length) return "";
      return items.map((url,i)=>linkButton(url, items.length>1 ? `${label} ${i+1}` : label)).join("");
    }

    const eventCards = events && events.length ? events.map(rawEvent => {
      const ev = enrichWithAlbum(rawEvent);
      const title = (lang==="en" ? ev.nameEn || ev.name : ev.name) || t("event");
      return `
      <article class="event-card">
        <header class="event-body">
          ${ev.sample ? `<span class="badge">${t("sample")}</span>` : ``}
          <h3>${escapeHtml(title)}</h3>
          <div class="event-meta">
            ${ev.date ? `<span>${escapeHtml(ev.date)}</span>` : ``}
            ${ev.time ? `<span>${escapeHtml(ev.time)}</span>` : ``}
            ${ev.place ? `<span>${escapeHtml(ev.place)}</span>` : ``}
          </div>
        </header>
        <div class="event-cover">
          ${visualPhotoCarousel(ev,`<div class="event-placeholder">${item.year}</div>`,title)}
        </div>
        <div class="event-body">
          <div class="event-links">
            ${linkButton(ev.photosUrl,t("eventPhotos"))}
            ${multiLinks(rawEvent.documents,t("eventDocs"))}
            ${multiLinks(rawEvent.videos,t("eventVideos"))}
          </div>
        </div>
      </article>
    `;
    }).join("") : `<p>${lang==="es"?"Todavía no hay eventos cargados.":"No events have been added yet."}</p>`;

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">${item.year} · MBA 83-85</div>
          <h1>${escapeHtml(siteText(key,"title",item.title[lang]))}</h1>${commentHtml(siteText(key,"pageComment",item.subtitle[lang]))}
        </div></section>
        <section class="section"><div class="container">
          <div class="section-head">
            <h2>${t("events")}</h2>
            ${commentHtml(siteText(key,"sectionComment",lang==="es"
              ?"Cada celebración contiene varios eventos. Cada evento puede tener sus propias fotos, documentos y vídeos."
              :"Each celebration contains several events. Each event can have its own photos, documents and videos."))}
          </div>
          <div class="event-grid">${eventCards}</div>
        </div></section>
      </main>`;
  }

  function lunchItems(city){
    return remoteData?.lunches?.[city] || (C.lunches[city]||[]).map(x=>({...x,sample:true}));
  }
  function normalizeLunchTitle(value){
    const text=String(value||"");
    if(lang==="es") return text.replace(/^Comidas? de\s+/,"Comidas ");
    return text.replace(/\blunch\b/i,"lunches");
  }
  function lunchYearLabel(item){
    const raw=String(item.year||item.date||"");
    if(raw==="2023-")return lang==="es"?"2023 y anteriores":"2023 and earlier";
    return raw.match(/(?:19|20)\d{2}/)?.[0]||raw;
  }
  function lunchAlbumRoute(city,id){return "album/"+city+"/"+encodeURIComponent(id);}
  function lunches(city){
    const cityName=city==="madrid"?"Madrid":"Barcelona";
    const note=siteText(city,"pageComment",city==="madrid"?t("lunchNoteMadrid"):t("lunchNoteBarcelona"));
    const cards=lunchItems(city).map(x=>{
      const year=lunchYearLabel(x),label=normalizeLunchTitle(x.title?.[lang]||x.title?.es||(lang==="es"?"Comidas de ":"Lunch in ")+cityName);
      const route=lunchAlbumRoute(city,x.id||"");
      const album=lunchAlbumCache.get(x.id);
      const ready=x.id&&!x.sample&&x.url&&x.url!=="#pending";
      return `<article class="lunch-card">
        ${ready?`<a class="lunch-art lunch-cover" href="#${escapeHtml(route)}" data-lunch-cover="${escapeHtml(x.id)}" aria-label="${escapeHtml((lang==="es"?"Ver fotos de ":"View photos of ")+label+" "+year)}">
          ${album?`<img src="${escapeHtml(album.coverUrl)}" alt="${escapeHtml(label)}" loading="lazy">`:`<span class="album-cover-status">${lang==="es"?"Cargando portada…":"Loading cover…"}</span>`}
          <span class="lunch-cover-year">${escapeHtml(year)}</span></a>`:`<div class="lunch-art"><span>${escapeHtml(year)}</span></div>`}
        <div class="body">${x.sample?`<span class="badge">${t("sample")}</span>`:""}
          <h3>${escapeHtml(label)}</h3>
          ${ready?`<a class="card-cta" href="#${escapeHtml(route)}">${lang==="es"?"Ver fotos":"View photos"}</a>`:`<div class="card-cta">${t("photos")} · ${t("pending")}</div>`}
        </div></article>`;
    }).join("")||`<p>${lang==="es"?"Todavía no hay comidas publicadas.":"No lunches have been published yet."}</p>`;
    return `<main><section class="page-hero"><div class="container"><div class="eyebrow">${t("lunchArchive")}</div><h1>${escapeHtml(siteText(city,"title",lang==="es"?"Comidas "+cityName:cityName+" lunches"))}</h1>${commentHtml(note)}</div></section>
      <section class="section"><div class="container"><div class="lunch-grid">${cards}</div></div></section></main>`;
  }
  function lunchGallery(route){
    const parts=route.split("/"),city=parts[1];
    let id;try{id=decodeURIComponent(parts[2]||"")}catch(e){return lunches("madrid")}
    if(!["madrid","barcelona"].includes(city))return home();
    const cityName=city==="madrid"?"Madrid":"Barcelona",es=lang==="es";
    const item=lunchItems(city).find(x=>x.id===id);
    const title=normalizeLunchTitle((es?"Comidas de ":"Lunch in ")+cityName+(item?" · "+lunchYearLabel(item):""));
    const album=lunchAlbumCache.get(id),error=lunchAlbumErrors.get(id);
    const media=albumMedia(album);
    const photos=media.filter(x=>x.type!=="video");
    const videos=media.filter(x=>x.type==="video");
    let content;
    if(!item)content=`<p>${es?"Esta comida no está disponible.":"This lunch is not available."}</p>`;
    else if(error)content=`<p role="alert">${escapeHtml(error)}</p><button class="btn btn-primary" type="button" data-album-retry="${escapeHtml(id)}">${es?"Volver a intentar":"Try again"}</button>`;
    else if(!album)content=`<p class="album-loading" role="status" data-album-load="${escapeHtml(id)}">${es?"Cargando las fotografías del álbum…":"Loading the album photographs…"}</p>`;
    else {
      const summary=[
        photos.length ? `${photos.length} ${es?(photos.length===1?"foto":"fotos"):(photos.length===1?"photo":"photos")}` : "",
        videos.length ? `${videos.length} ${es?(videos.length===1?"vídeo":"vídeos"):(videos.length===1?"video":"videos")}` : ""
      ].filter(Boolean).join(" · ");
      content=`<p class="album-count">${summary}${photos.length ? (es?" · Pulsa una foto para ampliarla":" · Select a photo to enlarge") : ""}</p>
        <div class="lunch-gallery-grid" data-photo-title="${escapeHtml(title)}">${media.map((entry,index)=>{
          if(entry.type==="video"){
            return `<div class="carousel-slide lunch-gallery-video-wrap"><video class="lunch-gallery-video" controls playsinline preload="metadata" poster="${escapeHtml(entry.posterUrl||entry.thumbnailUrl||"")}"><source src="${escapeHtml(entry.url)}" type="${escapeHtml(entry.contentType||"video/mp4")}"></video><button class="gallery-video-open" type="button" data-album-video="${index}" aria-haspopup="dialog">${es?"Ampliar vídeo":"Enlarge video"}</button></div>`;
          }
          return `<div class="carousel-slide"><button class="lunch-gallery-photo carousel-photo-open" type="button" data-album-photo="${index}" aria-haspopup="dialog" aria-label="${es?"Ampliar foto":"Enlarge photo"} ${index+1}"><img src="${escapeHtml(entry.thumbnailUrl||entry.url)}" data-full-src="${escapeHtml(entry.url)}" alt="${escapeHtml(title)} · ${index+1}" loading="lazy" decoding="async"></button></div>`;
        }).join("")}</div>`;
    }
    return `<main class="lunch-album-page"><div class="album-toolbar"><div class="container"><a class="btn btn-primary" href="#${city}">${es?"Volver a ":"Back to "}${cityName}</a><span>${escapeHtml(title)}</span></div></div>
      <section class="section"><div class="container"><h1>${escapeHtml(title)}</h1>${content}
      ${album?`<div class="album-bottom"><a class="btn btn-primary" href="#${city}">${es?"Volver a ":"Back to "}${cityName}</a></div>`:""}</div></section></main>`;
  }
  function initLunchAlbumUI(openPhoto){
    $$("[data-lunch-cover]").forEach(cover=>{
      const id=cover.dataset.lunchCover;
      loadLunchAlbum(id).then(album=>{
        if(!cover.isConnected)return;
        const image=document.createElement("img");image.src=album.coverUrl;image.alt=album.title?.[lang]||album.title?.es||"";
        cover.querySelector("img")?.remove();cover.querySelector(".album-cover-status")?.remove();cover.prepend(image);
      }).catch(()=>{const status=cover.querySelector(".album-cover-status");if(status)status.textContent=lang==="es"?"Ver fotografías":"View photographs";});
    });
    const loader=$("[data-album-load]");
    if(loader){const route=currentRoute();loadLunchAlbum(loader.dataset.albumLoad).catch(()=>{}).finally(()=>{if(currentRoute()===route)render();});}
    $$("[data-album-retry]").forEach(button=>button.addEventListener("click",()=>{lunchAlbumErrors.delete(button.dataset.albumRetry);render();}));
    $$("[data-album-photo],[data-album-video]").forEach(button=>button.addEventListener("click",()=>openPhoto(button.closest(".lunch-gallery-grid"),Number(button.dataset.albumPhoto??button.dataset.albumVideo),button)));
  }

  function momentItems(){
    return remoteData && Array.isArray(remoteData.moments)
      ? remoteData.moments : (C.otherMoments||[]).map(item=>({...item,sample:true}));
  }
  function momentTitle(item){
    return siteText("moment-"+item?.id,"title",item?.title?.[lang]||item?.title?.es||(typeof item?.title==="string"?item.title:""));
  }
  function moments(id){
    const items=momentItems().filter(item=>!id||item.id===id);
    const origin=id?"moment-"+id:"moments";
    const cards = items && items.length ? items.map(rawItem => {
      const x = enrichWithAlbum(rawItem);
      const title = momentTitle(x);
      const href = x.photosUrl && x.photosUrl !== "#pending" ? x.photosUrl : "#pending";
      return `
        <article class="moment-card">
          <header class="moment-body">
            ${x.sample ? `<span class="badge">${t("sample")}</span>` : ``}
            <h3>${escapeHtml(title)}</h3>
            <div class="event-meta">
              ${(x.period||x.date) ? `<span>${escapeHtml(x.period||x.date)}</span>` : ``}
              ${x.place ? `<span>${escapeHtml(x.place)}</span>` : ``}
            </div>
          </header>
          <div class="moment-cover">
            ${visualPhotoCarousel(x,`<div class="moment-placeholder">MBA<br>83-85</div>`,title)}
          </div>
          <div class="moment-body">
            ${href==="#pending"
              ? `<span class="event-link disabled">${t("viewAlbum")} · ${t("pending")}</span>`
              : `<a class="event-link" href="${escapeHtml(isGooglePhotosUrl(href)?"#"+photoAlbumRoute(origin,href):href)}"${isGooglePhotosUrl(href)?"":' target="_blank" rel="noopener"'}>${t("viewAlbum")} →</a>`}
          </div>
        </article>`;
    }).join("") : `<p>${lang==="es"?"Todavía no hay otros momentos publicados.":"No other moments have been published yet."}</p>`;

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">MBA 83-85</div>
          <h1>${escapeHtml(id?momentTitle(items[0]):siteText("moments","title",t("moments")))}</h1>
          ${commentHtml(siteText(origin,"pageComment",id?"":t("momentsLead")))}
          ${id?'<a class="btn btn-secondary" href="#history">'+(lang==="es"?"Volver a los recuerdos":"Back to memories")+'</a>':""}
        </div></section>
        <section class="section"><div class="container">
          <div class="moments-grid">${cards}</div>
        </div></section>
      </main>`;
  }

  function memoriam(){
    let items = null;
    if(remoteData && Array.isArray(remoteData.memoriam)){
      items = remoteData.memoriam;
    } else {
      items = (C.memoriamSample || []).map(x => ({...x, sample:true}));
    }

    // Compatibility with the older one-photo model.
    // In Memoriam uses a maximum of two photos. The one marked as primary is shown first.
    items = (items || []).map(x => {
      let photos = Array.isArray(x.photos) ? x.photos.filter(p=>p && p.url) : [];
      if(!photos.length && x.photoUrl){
        photos = [{id:`${x.id || "mem"}-legacy`,url:x.photoUrl,primary:true}];
      }
      photos = photos
        .map((p,index)=>({...p,__order:index}))
        .sort((a,b)=>(b.primary===true)-(a.primary===true) || a.__order-b.__order)
        .slice(0,2)
        .map(({__order,...p})=>p);
      return {...x, photos};
    });
    function memoriamSortKey(item){
      const explicit = String(item?.sortName || item?.sortKey || "").trim();
      if(explicit) return explicit;

      let name = String(item?.name || "")
        .replace(/\s+-\s+.*$/, "")
        .replace(/\s*\([^)]*\)\s*$/, "")
        .replace(/\s+/g, " ")
        .trim();
      if(!name) return "";

      const tokens = name.split(" ");
      const given = new Set([
        "mª","ma","maría","maria","josé","jose","jesús","jesus","ana","isabel",
        "juan","carlos","javier","pedro","joaquín","joaquin","guillermo","antonio",
        "francisco","paco","manuel","miguel","luis","fernando","rafael","ramón","ramon",
        "ignacio","eduardo","enrique","alberto","alejandro","ricardo","roberto","santiago",
        "teresa","carmen","pilar","cristina","marta","elena","rosa","mercedes","beatriz"
      ]);

      let i=0;
      while(i < tokens.length-1 && given.has(tokens[i].toLocaleLowerCase("es"))) i++;
      return tokens.slice(i).join(" ") || name;
    }

    items.sort((a,b)=>{
      const aKey = memoriamSortKey(a);
      const bKey = memoriamSortKey(b);
      return aKey.localeCompare(bKey, lang==="es" ? "es" : "en", {sensitivity:"base"});
    });
    currentMemoriamItems = items;

    let cards = "";
    if(items.length){
      cards = items.map(x=>{
        const name = x.name || "";
        const media = x.photos.length
          ? visualPhotoCarousel({...x,photos:x.photos},`<div class="silhouette" aria-hidden="true"></div>`,name)
          : `<div class="media-placeholder"><div class="silhouette" aria-hidden="true"></div></div>`;
        return `
          <article class="mem-card">
            <div class="memoriam-carousel-wrap">${media}</div>
            <strong>${escapeHtml(name)}</strong>
            ${x.sample ? `<div class="mem-card-foot"><span class="badge">${t("sample")}</span></div>` : ``}
          </article>`;
      }).join("");
    } else if(remoteData) {
      cards = `<p>${lang==="es"?"Todavía no hay compañeros publicados en este espacio.":"No classmates have been published in this space yet."}</p>`;
    }

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">MBA 83-85</div><h1>${escapeHtml(siteText("memoriam","title","In Memoriam"))}</h1>${commentHtml(siteText("memoriam","pageComment",t("memoriamLead")))}
        </div></section>
        <section class="section soft"><div class="container"><div class="memoriam-grid">${cards}</div></div></section>
      </main>`;
  }


  function futureCard(key){
    const x=C.future[key], img=C.meta[x.imageKey];
    return `
      <a class="future-card" href="#future-${key}">
        <div class="future-image">
          <img src="${img}" alt="IESE ${x.city}" loading="lazy"
               onerror="this.style.display='none'; this.parentElement.style.background='linear-gradient(135deg,#d9d5d0,#aaa29b)'">
          <div class="future-caption"><small>IESE · ${x.city}</small><h3>${x.title[lang]}</h3></div>
        </div>
        <div class="future-body"><p>${x.text[lang]}</p><div class="card-cta">${t("explore")} →</div></div>
      </a>`;
  }

  function next(){
    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">NEXT</div><h1>${escapeHtml(siteText("next","title",lang==="es"?"Próximamente":"Next"))}</h1>${commentHtml(siteText("next","pageComment",t("nextLead")))}
        </div></section>
        <section class="section"><div class="container"><div class="future-grid">
          ${futureCard("madrid2028")}${futureCard("barcelona2030")}
        </div></div></section>
      </main>`;
  }

  function futureDetail(key){
    const x=C.future[key], img=C.meta[x.imageKey];
    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">IESE · ${x.city}</div><h1>${x.title[lang]}</h1>
        </div></section>
        <section class="section"><div class="container future-detail">
          <div class="hero-photo"><img src="${img}" alt="IESE ${x.city}"
            onerror="this.style.display='none'; this.parentElement.style.background='linear-gradient(135deg,#d9d5d0,#aaa29b)'"></div>
          <div>
            <p style="font-size:20px;color:#555;margin-top:0">${x.text[lang]}</p>
            <div class="status-box">${t("futureRegistration")}</div>
            <div style="margin-top:22px"><a class="btn btn-secondary" href="#next">← ${lang==="es"?"Volver":"Back"}</a></div>
          </div>
        </div></section>
      </main>`;
  }

  function routeContent(route){
    if(route.startsWith("photos/")) return photoGallery(route);
    if(route.startsWith("album/")) return lunchGallery(route);
    if(route==="home"||route==="history") return home();
    if(route==="madrid2023") return historical("madrid2023");
    if(route==="anniversary2025") return historical("anniversary2025");
    if(route==="madrid") return lunches("madrid");
    if(route==="barcelona") return lunches("barcelona");
    if(route.startsWith("moment-")) return moments(route.slice(7));
    if(route==="moments") return moments();
    if(route==="memoriam") return memoriam();
    if(route==="next") return next();
    if(route==="future-madrid2028") return futureDetail("madrid2028");
    if(route==="future-barcelona2030") return futureDetail("barcelona2030");
    return home();
  }

  function currentRoute(){
    return (location.hash || "#home").slice(1);
  }

  function render(){
    const oldLightbox=$("#photoLightbox");
    if(oldLightbox?.open)oldLightbox.close();
    carouselCleanups.forEach(cleanup=>cleanup());
    carouselCleanups=[];
    document.body.classList.remove("photo-lightbox-open");
    const route=currentRoute();
    document.documentElement.lang=lang;
    document.title = `${C.meta.name} · ${route==="home"?(lang==="es"?"Inicio":"Home"):route}`;
    document.getElementById("app").innerHTML = header()+routeContent(route)+footer()+photoLightboxMarkup();
    $$(".nav-link").forEach(a=>a.classList.toggle("active",a.dataset.route===routeSection(route)));
    bindUI();
    window.scrollTo(0,0);
    if(route==="history")$("#history")?.scrollIntoView({block:"start"});
  }


  function photoLightboxMarkup(){
    const es=lang==="es";
    return `
      <dialog id="photoLightbox" class="photo-lightbox" aria-labelledby="photoLightboxTitle">
        <div class="photo-lightbox-header">
          <p id="photoLightboxTitle"></p>
          <button class="photo-lightbox-close" type="button" aria-label="${es?"Cerrar vista ampliada":"Close enlarged view"}">×</button>
        </div>
        <div class="photo-lightbox-stage">
          <div class="photo-lightbox-track" tabindex="0" aria-label="${es?"Fotos y vídeos ampliados":"Enlarged photos and videos"}"></div>
        </div>
        <div class="photo-lightbox-controls">
          <button class="photo-lightbox-prev" type="button" aria-label="${es?"Anterior":"Previous"}">‹</button>
          <p class="photo-lightbox-count" aria-live="polite" aria-atomic="true"></p>
          <button class="photo-lightbox-next" type="button" aria-label="${es?"Siguiente":"Next"}">›</button>
        </div>
      </dialog>`;
  }

  function initPhotoLightbox(){
    const dialog=$("#photoLightbox");
    const track=$(".photo-lightbox-track",dialog);
    const prev=$(".photo-lightbox-prev",dialog),next=$(".photo-lightbox-next",dialog);
    const close=$(".photo-lightbox-close",dialog),count=$(".photo-lightbox-count",dialog);
    let currentIndex=0,photos=[],opener=null,sourceCarousel=null,sourceSlideIndex=0,scrollTimer=null;

    function update(index){
      currentIndex=photos.length?((index%photos.length)+photos.length)%photos.length:0;
      [...track.querySelectorAll(".photo-lightbox-slide")].forEach((slide,i)=>{
        if(i!==currentIndex)slide.querySelectorAll("video").forEach(video=>video.pause());
      });
      count.textContent=photos.length?`${currentIndex+1} / ${photos.length}`:"";
      prev.hidden=next.hidden=photos.length<2;
      prev.disabled=next.disabled=photos.length<2;
    }
    function goTo(index,smooth=true){
      const wrapped=index<0||index>=photos.length;
      update(index);
      track.scrollTo({left:currentIndex*track.clientWidth,behavior:smooth&&!wrapped&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"instant"});
    }
    close.addEventListener("click",()=>dialog.close());
    prev.addEventListener("click",()=>goTo(currentIndex-1));
    next.addEventListener("click",()=>goTo(currentIndex+1));
    dialog.addEventListener("keydown",event=>{
      if(event.key==="ArrowLeft"||event.key==="ArrowRight"){
        event.preventDefault();goTo(currentIndex+(event.key==="ArrowRight"?1:-1));
      }
    });
    track.addEventListener("scroll",()=>{
      clearTimeout(scrollTimer);
      scrollTimer=setTimeout(()=>update(Math.round(track.scrollLeft/(track.clientWidth||1))),90);
    },{passive:true});
    const onResize=()=>{if(dialog.open)goTo(currentIndex,false)};
    window.addEventListener("resize",onResize);
    carouselCleanups.push(()=>{clearTimeout(scrollTimer);window.removeEventListener("resize",onResize)});
    dialog.addEventListener("close",()=>{
      clearTimeout(scrollTimer);
      document.body.classList.remove("photo-lightbox-open");
      const sourceTrack=sourceCarousel?.querySelector(".carousel-track");
      if(sourceTrack&&sourceCarousel.isConnected){
        sourceTrack.scrollTo({left:sourceSlideIndex*sourceTrack.clientWidth,behavior:"auto"});
        [...sourceCarousel.querySelectorAll(".carousel-dot")].forEach((dot,i)=>dot.classList.toggle("active",i===sourceSlideIndex));
      }
      track.querySelectorAll("video").forEach(video=>video.pause());
      track.replaceChildren();
      if(opener?.isConnected)opener.focus({preventScroll:true});
    });
    return (carousel,index,button)=>{
      sourceCarousel=carousel;opener=button;
      const sourceSlides=[...carousel.querySelectorAll(".carousel-slide")];
      sourceSlideIndex=Math.max(0,sourceSlides.indexOf(button.closest(".carousel-slide")));
      carousel.querySelectorAll("video").forEach(video=>video.pause());
      photos=sourceSlides.map((slide,slideIndex)=>{
        const video=slide.querySelector("video"),img=slide.querySelector(".carousel-photo-open img,.lunch-gallery-photo img");
        if(video){
          const source=video.querySelector("source");
          return {type:"video",url:source?.src||video.currentSrc||video.src,poster:video.poster||"",contentType:source?.type||"video/mp4",slideIndex};
        }
        return {type:"photo",url:img?.dataset.fullSrc||img?.src||"",alt:img?.alt||"",slideIndex};
      }).filter(item=>item.url);
      if(!photos.length)return;
      const photoIndex=Math.max(0,photos.findIndex(item=>item.slideIndex===sourceSlideIndex));
      $("#photoLightboxTitle").textContent=carousel.dataset.photoTitle||(lang==="es"?"Fotos y vídeos":"Photos and videos");
      track.innerHTML=photos.map(item=>`<div class="photo-lightbox-slide">${item.type==="video"
        ? `<video controls playsinline preload="metadata" poster="${escapeHtml(item.poster)}" aria-label="${lang==="es"?"Vídeo":"Video"}"><source src="${escapeHtml(item.url)}" type="${escapeHtml(item.contentType)}"></video>`
        : `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.alt)}" draggable="false">`}</div>`).join("");
      document.body.classList.add("photo-lightbox-open");
      dialog.showModal();
      goTo(photoIndex,false);
      close.focus({preventScroll:true});
    };
  }

  function initCarousels(openPhoto){
    $$(".photo-carousel").forEach(carousel=>{
      const track=carousel.querySelector(".carousel-track");
      const slides=[...carousel.querySelectorAll(".carousel-slide")];
      const dots=[...carousel.querySelectorAll(".carousel-dot")];
      if(!track||!slides.length)return;
      let index=0,timer=null,startX=0,startY=0,dragged=false;
      track.addEventListener("pointerdown",event=>{startX=event.clientX;startY=event.clientY;dragged=false},{passive:true});
      track.addEventListener("pointermove",event=>{
        if(Math.abs(event.clientX-startX)>10||Math.abs(event.clientY-startY)>10)dragged=true;
      },{passive:true});
      slides.forEach((slide,i)=>{
        const button=slide.querySelector(".carousel-photo-open");
        if(button)button.addEventListener("click",event=>{
          if(dragged&&event.detail>0)return;
          openPhoto(carousel,i,button);
        });
      });
      const goTo=(nextIndex,smooth=true)=>{
        const wrapped=nextIndex<0||nextIndex>=slides.length;
        index=((nextIndex%slides.length)+slides.length)%slides.length;
        slides.forEach((slide,i)=>{if(i!==index)slide.querySelectorAll("video").forEach(video=>video.pause())});
        track.scrollTo({left:index*track.clientWidth,behavior:smooth&&!wrapped&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"instant"});
        dots.forEach((dot,i)=>dot.classList.toggle("active",i===index));
      };
      const prev=carousel.querySelector(".carousel-arrow.prev"),next=carousel.querySelector(".carousel-arrow.next");
      if(prev)prev.addEventListener("click",()=>goTo(index-1));
      if(next)next.addEventListener("click",()=>goTo(index+1));
      dots.forEach((dot,i)=>dot.addEventListener("click",()=>goTo(i)));
      track.addEventListener("scroll",()=>{
        clearTimeout(timer);
        timer=setTimeout(()=>{
          index=Math.round(track.scrollLeft/(track.clientWidth||1));
          dots.forEach((dot,i)=>dot.classList.toggle("active",i===index));
        },70);
      },{passive:true});
      const onResize=()=>goTo(index,false);
      window.addEventListener("resize",onResize);
      carouselCleanups.push(()=>{clearTimeout(timer);window.removeEventListener("resize",onResize)});
    });
  }

  function bindUI(){
    const openPhoto=initPhotoLightbox();
    initCarousels(openPhoto);
    initLunchAlbumUI(openPhoto);
    initPhotoAlbumUI();
    $$("[data-lang]").forEach(btn=>btn.addEventListener("click",()=>{
      lang=btn.dataset.lang;localStorage.setItem("mba83-lang",lang);render();
    }));
    const menu=$("#menuBtn"), panel=$("#mobilePanel");
    if(menu) menu.addEventListener("click",()=>panel.classList.toggle("open"));
    $$("#mobilePanel a").forEach(a=>a.addEventListener("click",()=>panel.classList.remove("open")));
    $$(".mem-open").forEach(btn=>btn.addEventListener("click",()=>openMemoriamGallery(btn.dataset.memId)));
    $$("[data-close-mem]").forEach(el=>el.addEventListener("click",closeMemoriamGallery));
    document.onkeydown = e=>{ if(e.key==="Escape") closeMemoriamGallery(); };
    const install=$("#installBtn");
    if(install){
      updateInstallButton();
      install.addEventListener("click",async()=>{
        if(window.matchMedia("(display-mode: standalone)").matches) return;

        install.setAttribute("aria-busy","true");
        try {
          // Prefer the modern Web Install API when this Chrome build exposes it.
          if(typeof navigator.install === "function"){
            await navigator.install();
          } else if(deferredPrompt){
            // beforeinstallprompt events are single-use.
            const promptEvent=deferredPrompt;
            deferredPrompt=null;
            updateInstallButton();
            await promptEvent.prompt();
            await promptEvent.userChoice;
          }
        } catch(error) {
          console.warn("PWA installation prompt failed:", error);
        } finally {
          install.removeAttribute("aria-busy");
          updateInstallButton();
        }
      });
    }
  }

  function updateInstallButton(){
    const button=$("#installBtn");
    if(!button) return;
    const standalone=window.matchMedia("(display-mode: standalone)").matches;
    const modernInstall=typeof navigator.install === "function";
    button.style.display=!standalone && (modernInstall || deferredPrompt) ? "inline-flex" : "none";
  }

  window.addEventListener("beforeinstallprompt",(e)=>{
    e.preventDefault();
    deferredPrompt=e;
    updateInstallButton();
  });

  window.addEventListener("appinstalled",()=>{
    deferredPrompt=null;
    updateInstallButton();
  });

  // Registration must not wait for the external content endpoint.
  if("serviceWorker" in navigator && window.isSecureContext){
    navigator.serviceWorker
      .register("/mbaiese8385-web/sw.js", {
        scope:"/mbaiese8385-web/",
        updateViaCache:"none"
      })
      .then(registration=>registration.update())
      .catch(error=>{
        console.warn("PWA service worker registration failed:", error);
      });
  }

  if(/iphone|ipad|ipod/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches){
    window.addEventListener("load",()=>setTimeout(()=>{
      const toast=$("#installToast"); if(toast) toast.classList.add("show");
    },1400));
  }

  window.addEventListener("focus",()=>refreshPublishedAlbums());
  document.addEventListener("visibilitychange",()=>{
    if(document.visibilityState==="visible")refreshPublishedAlbums();
  });
  setInterval(()=>refreshPublishedAlbums(),60000);

  window.addEventListener("hashchange",render);
  window.addEventListener("DOMContentLoaded",async()=>{
    activateAdminDeviceFromUrl();
    remoteData = await loadPublicData();
    try{ await primePublishedAlbums(); }catch(e){}
    render();
  });
})();


