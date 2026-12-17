// Runs in the separate DofusBook WebView. Read only visible equipment cells,
// ignoring set-bonus previews, ads, descriptions and other suggested builds.
(()=>{
  if(!document.body || document.readyState==='loading') return null;
  const cells=[];
  for(const img of document.querySelectorAll('.item img')){
    if(!img.getClientRects().length || !img.closest('.item').getClientRects().length) continue;
    const match=/\/items\/(\d+)(?:-\d+)?\.(?:webp|png)(?:[?#]|$)/i.exec(img.src);
    if(!match) continue;
    cells.push({name:img.alt.trim().slice(0,150),icon:Number(match[1])});
    if(cells.length>=16) break;
  }
  return cells.length?cells:null;
})()
