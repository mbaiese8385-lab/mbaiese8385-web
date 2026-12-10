// Shared by the website and its content administrator.
(() => {
  const C=window.MBA_CONTENT;
  const pair=(es,en)=>({es,en});
  const historicalNote=pair('Cada celebración contiene varios eventos. Cada evento puede tener sus propias fotos, documentos y vídeos.','Each celebration contains several events. Each event can have its own photos, documents and videos.');
  window.MBA_TEXT_DEFAULTS={
    madrid2023:{title:pair('40 Aniv. Madrid 2023','40th Anniversary Madrid 2023'),cardComment:pair('Recuerdos del encuentro de Madrid.','Memories from the Madrid gathering.'),pageComment:C.historical.madrid2023.subtitle,sectionComment:historicalNote},
    anniversary2025:{title:pair('40 Aniv. 2025','40th Anniversary 2025'),cardComment:pair('Fotos, vídeos y documentos.','Photos, videos and documents.'),pageComment:C.historical.anniversary2025.subtitle,sectionComment:historicalNote},
    madrid:{title:pair('Comidas Madrid','Madrid lunches'),cardComment:pair('Los encuentros de todos los años.','Gatherings from every year.'),pageComment:pair(C.copy.es.lunchNoteMadrid,C.copy.en.lunchNoteMadrid)},
    barcelona:{title:pair('Comidas Barcelona','Barcelona lunches'),cardComment:pair('Los encuentros de todos los años.','Gatherings from every year.'),pageComment:pair(C.copy.es.lunchNoteBarcelona,C.copy.en.lunchNoteBarcelona)},
    moments:{title:pair(C.copy.es.moments,C.copy.en.moments),pageComment:pair(C.copy.es.momentsLead,C.copy.en.momentsLead)},
    memoriam:{title:pair('In Memoriam','In Memoriam'),cardComment:pair('Un espacio para recordar a los compañeros que ya no están con nosotros.','A space to remember classmates who are no longer with us.'),pageComment:pair(C.copy.es.memoriamLead,C.copy.en.memoriamLead)},
    next:{title:pair('Próximamente','Next'),cardComment:pair('Las próximas grandes celebraciones.','The next major reunions.'),pageComment:pair(C.copy.es.nextLead,C.copy.en.nextLead)}
  };
})();
