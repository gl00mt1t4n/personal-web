// Mini blog: show the post named in the URL hash, else the first. Without JS every post shows.
const posts = [...document.querySelectorAll(".post")];
const links = [...document.querySelectorAll(".blog-tree a")];
const show = () => {
  const post = posts.find((p) => p.id === decodeURIComponent(location.hash.slice(1))) ?? posts[0];
  for (const p of posts) p.hidden = p !== post;
  for (const a of links) a.ariaCurrent = a.hash.slice(1) === post.id ? "page" : null;
  return post;
};
// Assigned, not added: nav.js re-runs this script on every visit. Hidden posts can't be scrolled to, so scroll after showing.
onhashchange = () => {
  if (posts[0].isConnected) show().scrollIntoView();
  else onhashchange = null; // the blog was swapped out
};
if (location.hash) onhashchange();
else show();
