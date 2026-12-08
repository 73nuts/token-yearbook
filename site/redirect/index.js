// fatecandle.com and www send every visitor to the yearbook site, keeping the path.
export default {
  fetch(request) {
    const url = new URL(request.url);
    return Response.redirect(`https://tokens.fatecandle.com${url.pathname}${url.search}`, 301);
  },
};
