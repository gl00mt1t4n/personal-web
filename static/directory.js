// Search projects.html. Without JS the controls stay hidden and every project shows.
const filters = document.querySelector("[data-filters]");
const search = document.getElementById("directory-search");
const rows = [...document.querySelectorAll("[data-project-id]")];
const count = document.getElementById("directory-count");
const empty = document.getElementById("directory-empty");

function apply() {
  const q = search.value.trim().toLowerCase().replace(/\s+/g, " ");
  let shown = 0;
  for (const row of rows) {
    row.hidden = !row.dataset.search.includes(q);
    if (!row.hidden) shown++;
  }
  count.textContent = shown;
  empty.hidden = shown > 0;
}

search.addEventListener("input", apply);
filters.hidden = false;
apply(); // the browser may restore a typed query on back/forward
