// The reference opens from a small central cluster, adding neighbours and
// connections as it unfolds. This is presentation only, never a physics reset.
export function constellationEntrance(now:number,bornAt:number,reducedMotion=false,local=false) {
  const progress=reducedMotion?1:Math.max(0,Math.min(1,(now-bornAt)/(local?850:2300)))
  const ease=progress*progress*(3-2*progress)
  const visible=Math.min(1,progress/.18),caption=Math.max(0,Math.min(1,(progress-.32)/.32))
  return {progress,opacity:visible*visible*(3-2*visible),spread:.035+.965*ease,size:local?.82+.18*ease:1,labelOpacity:caption*caption*(3-2*caption)}
}
