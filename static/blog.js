// Mini blog: the viewer stays empty until a title is hovered or clicked. Clicking also puts the post in the URL
// (blog.html#<id>) so it can be shared; Back/Forward follow it. Without JS every post shows.
const posts = [...document.querySelectorAll(".post")];
const links = [...document.querySelectorAll(".blog-list a")];
const show = (id) => {
  for (const p of posts) p.hidden = p.id !== id;
  for (const a of links) a.ariaCurrent = a.hash.slice(1) === id ? "page" : null;
};
for (const a of links) {
  const id = a.hash.slice(1);
  a.addEventListener("mouseenter", () => show(id));
  a.addEventListener("click", () => show(id)); // the hash may already be this post after hovering another
}
const fromHash = () => decodeURIComponent(location.hash.slice(1));
// Assigned, not added: nav.js re-runs this script on every visit.
onhashchange = () => {
  if (!posts[0]?.isConnected) return (onhashchange = null); // the blog was swapped out
  show(fromHash());
  document.getElementById(fromHash())?.scrollIntoView({ block: "nearest" });
};
const search = document.getElementById("blog-search");
if (search) {
  const items = [...document.querySelectorAll(".blog-list > li")];
  const apply = () => {
    const q = search.value.trim().toLowerCase();
    for (const li of items) {
      const id = li.querySelector("a")?.getAttribute("href")?.slice(1);
      const body = id ? document.getElementById(id)?.textContent.toLowerCase() || "" : "";
      li.hidden = !!q && !li.textContent.toLowerCase().includes(q) && !body.includes(q);
    }
  };
  search.addEventListener("input", apply);
  apply();
}
show(fromHash());
