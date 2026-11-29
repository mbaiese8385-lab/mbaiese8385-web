
(() => {
  const C = window.MBA_CONTENT;
  let lang = localStorage.getItem("mba83-lang") || C.meta.defaultLang || "es";
  let deferredPrompt = null;
  let remoteData = null;
  let currentMemoriamItems = [];
  let carouselCleanups = [];
  const ADMIN_DEVICE_KEY = "mba83-admin-device";
  const ADMIN_URL = "https://docs.google.com/spreadsheets/d/11tNz5exGYpiwVmcJuMCGclZHqrlamjI5hxnUK2N804w/edit";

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

  function loadPublicData(){
    const endpoint = C.meta.publicDataEndpoint;
    if(!endpoint) return Promise.resolve(null);

    return new Promise((resolve) => {
      const callbackName = "__mbaPublicData_" + Date.now();
      const script = document.createElement("script");
      const timeout = setTimeout(() => finish(null), 7000);

      function finish(data){
        clearTimeout(timeout);
        try { delete window[callbackName]; } catch(e) {}
        script.remove();
        resolve(data || null);
      }

      window[callbackName] = (data) => finish(data);
      script.onerror = () => finish(null);
      const sep = endpoint.includes("?") ? "&" : "?";
      script.src = endpoint + sep + "action=publicData&callback=" + encodeURIComponent(callbackName) + "&_=" + Date.now();
      document.head.appendChild(script);
    });
  }

  function logo(srcClass=""){
    return `<img class="${srcClass}" src="assets/mba83-85-fam-logo.png" alt="MBA 83-85 fam">`;
  }

  function header(){
    const nav = C.nav[lang].map(([route,label]) =>
      `<a class="nav-link" data-route="${route}" href="#${route}">${label}</a>`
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
            ${C.nav[lang].map(([r,l])=>`<a href="#${r}">${l}</a>`).join("")}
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
    ["moments",lang==="es"?"83–hoy":"83–today", t("moments"), lang==="es"?"Encuentros y recuerdos fuera de las celebraciones generales.":"Gatherings and memories outside the main class celebrations."],
    ["memoriam","In Memoriam","In Memoriam", lang==="es"?"Un espacio para recordar a los compañeros que ya no están con nosotros.":"A space to remember classmates who are no longer with us."],
    ["next","2028 · 2030", lang==="es"?"Próximamente":"Next", lang==="es"?"Las próximas grandes celebraciones.":"The next major reunions."]
  ];

  function home(){
    const cards = homeCards().map(([route,year,title,desc]) => `
      <a class="card" href="#${route}">
        <div class="card-media red"><div class="card-year">${year}</div></div>
        <div class="card-body"><h3>${title}</h3><p>${desc}</p><div class="card-cta">${t("explore")} →</div></div>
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
                <a class="btn btn-primary" href="#next">${lang==="es"?"Ver próximas celebraciones":"See next reunions"}</a>
                <a class="btn btn-secondary" href="#madrid2023">${lang==="es"?"Explorar recuerdos":"Explore memories"}</a>
                ${isAdminDevice() ? `<a class="btn btn-secondary admin-edit-btn" href="${ADMIN_URL}" target="_blank" rel="noopener">${lang==="es"?"Editar web":"Edit website"}</a>` : ""}
              </div>
            </div>
          </div>
        </section>
        <section class="section soft">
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
    let photos = Array.isArray(item?.photos) ? item.photos.filter(p=>p && p.url).slice(0,4) : [];
    if(!photos.length && item?.coverUrl){
      photos=[{url:item.coverUrl,primary:true}];
    }
    if(!photos.length) return `<div class="media-placeholder">${placeholderHtml}</div>`;

    const carouselId = `car-${String(item?.id || Math.random()).replace(/[^A-Za-z0-9_-]/g,"")}`;
    const slides = photos.map((p,i)=>`
      <div class="carousel-slide" data-slide="${i}">
        <button type="button" class="carousel-photo-open" aria-haspopup="dialog" aria-label="${lang==="es"?"Ampliar foto":"Enlarge photo"} ${i+1}: ${escapeHtml(altText||"")}">
          <img src="${escapeHtml(p.url)}" alt="${escapeHtml(altText||"")} ${i+1}" loading="lazy" draggable="false">
        </button>
      </div>`).join("");

    const dots = photos.length>1
      ? `<div class="carousel-dots" aria-label="${lang==="es"?"Posición de la galería":"Gallery position"}">
          ${photos.map((_,i)=>`<button type="button" class="carousel-dot ${i===0?"active":""}" data-carousel-dot="${carouselId}" data-index="${i}" aria-label="${lang==="es"?"Foto":"Photo"} ${i+1}"></button>`).join("")}
        </div>`
      : "";

    const arrows = photos.length>1
      ? `<button type="button" class="carousel-arrow prev" data-carousel-prev="${carouselId}" aria-label="${lang==="es"?"Foto anterior":"Previous photo"}">‹</button>
         <button type="button" class="carousel-arrow next" data-carousel-next="${carouselId}" aria-label="${lang==="es"?"Foto siguiente":"Next photo"}">›</button>`
      : "";

    return `
      <div class="photo-carousel" id="${carouselId}" data-count="${photos.length}" data-photo-title="${escapeHtml(altText||"")}">
        <div class="carousel-track">${slides}</div>
        ${arrows}
        ${dots}
      </div>`;
  }

  function historical(key){
    const item = C.historical[key];
    const celebrationId = key==="madrid2023" ? "MADRID2023" : "ANIV2025";

    let events = null;
    if(remoteData && Array.isArray(remoteData.events)){
      events = remoteData.events.filter(x => x.celebrationId === celebrationId);
    } else if(C.historicalEvents && Array.isArray(C.historicalEvents[key])) {
      events = C.historicalEvents[key];
    }

    function linkButton(url,label){
      if(!url || url==="#pending") return `<span class="event-link disabled">${label} · ${t("pending")}</span>`;
      return `<a class="event-link" href="${url}" target="_blank" rel="noopener">${label} →</a>`;
    }

    function multiLinks(items,label){
      if(!Array.isArray(items) || !items.length) return "";
      return items.map((url,i)=>linkButton(url, items.length>1 ? `${label} ${i+1}` : label)).join("");
    }

    const eventCards = events && events.length ? events.map(ev => {
      const title = (lang==="en" ? ev.nameEn || ev.name : ev.name) || t("event");
      return `
      <article class="event-card">
        <div class="event-cover">
          ${visualPhotoCarousel(ev,`<div class="event-placeholder">${item.year}</div>`,title)}
        </div>
        <div class="event-body">
          ${ev.sample ? `<span class="badge">${t("sample")}</span>` : ``}
          <h3>${escapeHtml(title)}</h3>
          <div class="event-meta">
            ${ev.date ? `<span>${escapeHtml(ev.date)}</span>` : ``}
            ${ev.time ? `<span>${escapeHtml(ev.time)}</span>` : ``}
            ${ev.place ? `<span>${escapeHtml(ev.place)}</span>` : ``}
          </div>
          <div class="event-links">
            ${linkButton(ev.photosUrl,t("eventPhotos"))}
            ${multiLinks(ev.documents,t("eventDocs"))}
            ${multiLinks(ev.videos,t("eventVideos"))}
          </div>
        </div>
      </article>
    `;
    }).join("") : `<p>${lang==="es"?"Todavía no hay eventos cargados.":"No events have been added yet."}</p>`;

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">${item.year} · MBA 83-85</div>
          <h1>${item.title[lang]}</h1><p>${item.subtitle[lang]}</p>
        </div></section>
        <section class="section"><div class="container">
          <div class="section-head">
            <h2>${t("events")}</h2>
            <p>${lang==="es"
              ?"Cada celebración contiene varios eventos. Cada evento puede tener sus propias fotos, documentos y vídeos."
              :"Each celebration contains several events. Each event can have its own photos, documents and videos."}</p>
          </div>
          <div class="event-grid">${eventCards}</div>
        </div></section>
      </main>`;
  }

  function lunches(city){
    const cityName = city==="madrid" ? "Madrid" : "Barcelona";
    const note = city==="madrid" ? t("lunchNoteMadrid") : t("lunchNoteBarcelona");

    let items = null;
    if(remoteData && remoteData.lunches && Array.isArray(remoteData.lunches[city])){
      items = remoteData.lunches[city];
    } else {
      items = C.lunches[city].map(x => ({...x, sample:true}));
    }

    const cards = items.length ? items.map(x => {
      const href = x.url && x.url !== "#pending" ? x.url : "#pending";
      const label = x.title?.[lang] || x.title || (city==="madrid" ? (lang==="es"?"Comida de Madrid":"Madrid lunch") : (lang==="es"?"Comida de Barcelona":"Barcelona lunch"));
      const rawYear = String(x.year || x.date || "");
      const yearMatch = rawYear.match(/(?:19|20)\\d{2}/);
      const year = yearMatch ? yearMatch[0] : rawYear;
      return `
      <div class="lunch-card">
        <div class="lunch-art"><span>${year}</span></div>
        <div class="body">
          ${x.sample ? `<span class="badge">${t("sample")}</span>` : ``}
          <h3>${label}</h3>
          ${href==="#pending"
            ? `<div class="card-cta">${t("photos")} · ${t("pending")}</div>`
            : `<a class="card-cta" href="${href}" target="_blank" rel="noopener">${t("photos")} →</a>`}
        </div>
      </div>`;
    }).join("") : `<p>${lang==="es"?"Todavía no hay comidas publicadas.":"No lunches have been published yet."}</p>`;

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">${t("lunchArchive")}</div>
          <h1>${cityName}</h1><p>${note}</p>
        </div></section>
        <section class="section"><div class="container">
          <div class="note-box">${note}</div>
          <div class="lunch-grid">${cards}</div>
        </div></section>
      </main>`;
  }

  function moments(){
    let items = null;
    if(remoteData && Array.isArray(remoteData.moments)){
      items = remoteData.moments;
    } else {
      items = (C.otherMoments || []).map(x => ({...x, sample:true}));
    }

    const cards = items && items.length ? items.map(x => {
      const title = x.title?.[lang] || x.title || "";
      const href = x.photosUrl && x.photosUrl !== "#pending" ? x.photosUrl : "#pending";
      return `
        <article class="moment-card">
          <div class="moment-cover">
            ${visualPhotoCarousel(x,`<div class="moment-placeholder">MBA<br>83-85</div>`,title)}
          </div>
          <div class="moment-body">
            ${x.sample ? `<span class="badge">${t("sample")}</span>` : ``}
            <h3>${escapeHtml(title)}</h3>
            <div class="event-meta">
              ${x.date ? `<span>${escapeHtml(x.date)}</span>` : ``}
              ${x.place ? `<span>${escapeHtml(x.place)}</span>` : ``}
            </div>
            ${href==="#pending"
              ? `<span class="event-link disabled">${t("viewAlbum")} · ${t("pending")}</span>`
              : `<a class="event-link" href="${href}" target="_blank" rel="noopener">${t("viewAlbum")} →</a>`}
          </div>
        </article>`;
    }).join("") : `<p>${lang==="es"?"Todavía no hay otros momentos publicados.":"No other moments have been published yet."}</p>`;

    return `
      <main>
        <section class="page-hero"><div class="container">
          <div class="eyebrow">MBA 83-85</div>
          <h1>${t("moments")}</h1>
          <p>${t("momentsLead")}</p>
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
          <div class="eyebrow">MBA 83-85</div><h1>In Memoriam</h1><p>${t("memoriamLead")}</p>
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
          <div class="eyebrow">NEXT</div><h1>${lang==="es"?"Próximamente":"Next"}</h1><p>${t("nextLead")}</p>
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
    if(route==="home") return home();
    if(route==="madrid2023") return historical("madrid2023");
    if(route==="anniversary2025") return historical("anniversary2025");
    if(route==="madrid") return lunches("madrid");
    if(route==="barcelona") return lunches("barcelona");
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
    $$(".nav-link").forEach(a=>a.classList.toggle("active",a.dataset.route===route));
    bindUI();
    window.scrollTo(0,0);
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
          <div class="photo-lightbox-track" tabindex="0" aria-label="${es?"Fotos ampliadas":"Enlarged photos"}"></div>
          <button class="photo-lightbox-prev" type="button" aria-label="${es?"Foto anterior":"Previous photo"}">‹</button>
          <button class="photo-lightbox-next" type="button" aria-label="${es?"Foto siguiente":"Next photo"}">›</button>
        </div>
        <p class="photo-lightbox-count" aria-live="polite" aria-atomic="true"></p>
      </dialog>`;
  }

  function initPhotoLightbox(){
    const dialog=$("#photoLightbox");
    const track=$(".photo-lightbox-track",dialog);
    const prev=$(".photo-lightbox-prev",dialog),next=$(".photo-lightbox-next",dialog);
    const close=$(".photo-lightbox-close",dialog),count=$(".photo-lightbox-count",dialog);
    let currentIndex=0,photos=[],opener=null,sourceCarousel=null,scrollTimer=null;

    function update(index){
      currentIndex=Math.max(0,Math.min(photos.length-1,index));
      count.textContent=photos.length?`${currentIndex+1} / ${photos.length}`:"";
      prev.hidden=next.hidden=photos.length<2;
      prev.disabled=currentIndex===0;
      next.disabled=currentIndex===photos.length-1;
    }
    function goTo(index,smooth=true){
      update(index);
      track.scrollTo({left:currentIndex*track.clientWidth,behavior:smooth&&!window.matchMedia("(prefers-reduced-motion: reduce)").matches?"smooth":"auto"});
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
        sourceTrack.scrollTo({left:currentIndex*sourceTrack.clientWidth,behavior:"auto"});
        [...sourceCarousel.querySelectorAll(".carousel-dot")].forEach((dot,i)=>dot.classList.toggle("active",i===currentIndex));
      }
      track.replaceChildren();
      if(opener?.isConnected)opener.focus({preventScroll:true});
    });
    return (carousel,index,button)=>{
      sourceCarousel=carousel;opener=button;
      photos=[...carousel.querySelectorAll(".carousel-slide img")].map(img=>({url:img.src,alt:img.alt}));
      if(!photos.length)return;
      $("#photoLightboxTitle").textContent=carousel.dataset.photoTitle||(lang==="es"?"Fotos":"Photos");
      track.innerHTML=photos.map(photo=>`<div class="photo-lightbox-slide"><img src="${escapeHtml(photo.url)}" alt="${escapeHtml(photo.alt)}" draggable="false"></div>`).join("");
      document.body.classList.add("photo-lightbox-open");
      dialog.showModal();
      goTo(index,false);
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
        button.addEventListener("click",event=>{
          if(dragged&&event.detail>0)return;
          openPhoto(carousel,i,button);
        });
      });
      const goTo=(nextIndex,smooth=true)=>{
        index=Math.max(0,Math.min(slides.length-1,nextIndex));
        track.scrollTo({left:index*track.clientWidth,behavior:smooth?"smooth":"auto"});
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

  window.addEventListener("hashchange",render);
  window.addEventListener("DOMContentLoaded",async()=>{
    activateAdminDeviceFromUrl();
    remoteData = await loadPublicData();
    render();
  });
})();
