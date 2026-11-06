// 设计稿的浅色与深色：地址带 ?theme=dark 或系统为深色时用深色；?theme=light 强制浅色。
(function () {
  var asked = new URLSearchParams(location.search).get('theme');
  var dark = asked ? asked === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
