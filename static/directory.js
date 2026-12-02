// Filters projects.html by search text and one tag. Progressive: without JS the controls stay hidden and every row shows.
const filters = document.querySelector("[data-filters]");
const search = document.getElementById("directory-search");
const buttons = [...filters.querySelectorAll("button[data-tag]")];
const rows = [...document.querySelectorAll("[data-project-id]")];
const sections = [...document.querySelectorAll("[data-section]")];
const count = document.getElementById("directory-count");
const empty = document.getElementById("directory-empty");
let tag = "";

function apply() {
  const q = search.value.trim().toLowerCase().replace(/\s+/g, " ");
  let shown = 0;
  for (const row of rows) {
    row.hidden = !(row.dataset.search.includes(q) && (!tag || row.dataset.tags.split(" ").includes(tag)));
    if (!row.hidden) shown++;
  }
  for (const s of sections) s.hidden = !s.querySelector("[data-project-id]:not([hidden])");
  count.textContent = shown;
  empty.hidden = shown > 0;
}

for (const b of buttons) {
  b.addEventListener("click", () => {
    tag = b.dataset.tag;
    for (const o of buttons) o.setAttribute("aria-pressed", o === b);
    apply();
  });
}
search.addEventListener("input", apply);
filters.hidden = false;
apply(); // the browser may restore a typed query on back/forward
