let CUPS = 0;

/** A coffee cup filled to the given share */
function cup(share, size, tone = "") {
  const id = "c" + ++CUPS,
    box = make("span", null, "cup " + tone),
    v = Math.max(0, Math.min(1, share / 100));
  if (size) box.style.width = size + "px";
  box.innerHTML = `<svg viewBox="0 0 60 56" aria-hidden="true">
    <path class="body" d="M42 14h5.5a8.5 8.5 0 0 1 0 17h-7" fill="none" stroke-width="4.6"/>
    <path class="body" d="M5 4H45L41.4 44.5a6 6 0 0 1-6 5.5H14.6a6 6 0 0 1-6-5.5Z" stroke="none"/>
    <clipPath id="${id}"><path d="M9.2 8H40.8L37.8 42.8a4 4 0 0 1-4 3.7H16.2a4 4 0 0 1-4-3.7Z"/></clipPath>
    <g clip-path="url(#${id})"><rect class="well" x="5" y="4" width="40" height="46"/>
    <g class="fill" style="--v:${v}"><rect class="coffee" x="5" y="8" width="40" height="42"/><rect class="crema" x="5" y="8" width="40" height="3"/></g></g>
    <path class="dish" d="M7 54H43" stroke-width="2.4" stroke-linecap="round"/></svg>`;
  return box;
}
