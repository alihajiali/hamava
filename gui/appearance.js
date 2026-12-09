'use strict';
// Apply non-secret display preferences before the first paint.
try{const p=JSON.parse(localStorage.getItem('hamava.ui')||'{}');document.documentElement.dataset.theme=p.theme==='light'?'light':'dark';document.documentElement.lang=p.locale==='fa'?'fa':'en';document.documentElement.dir=p.locale==='fa'?'rtl':'ltr';}catch{}
