/* 首页与经典 Service Worker 共用。所有资源路径相对于站点根目录。 */
(function (exports) {
  'use strict';
  const lessonFiles = ['index.html', 'styles.css', 'physics.js', 'lesson.js', 'app.js'];
  const lessons = [
    { slug: '01-fma', topic: '力与加速度', title: '为什么同样用力，轻车跑得更快？' },
    { slug: '02-collision', topic: '碰撞与动量', title: '大球撞小球，速度去了哪里？' },
    { slug: '03-energy', topic: '机械能转化', title: '小车从高处滑下，能冲过更高的山丘吗？' },
    { slug: '04-friction', topic: '斜坡与摩擦', title: '木块在斜坡上，什么时候会滑下来？' },
    { slug: '05-spring', topic: '弹簧与弹力', title: '弹簧挂上越重的砝码，会拉长多少？' },
    { slug: '06-pendulum', topic: '圆周与摆动', title: '秋千摆得快慢，到底由什么决定？' }
  ].map(item => {
    const files = lessonFiles.map(name => `lessons/${item.slug}/${name}`);
    return { ...item, number: parseInt(item.slug, 10), href: './' + files[0], files };
  });
  const upcoming = [];

  exports.lessons = lessons;
  exports.upcoming = upcoming;
  exports.modules = [
    ['index.html', 'home.css', 'manifest.webmanifest'],
    ['woodTexture.js', 'catalog.js', 'audio.js', 'playback.js', 'lessonShell.js', 'hints.js', 'hints.css'].map(name => 'shared/' + name),
    ...lessons.map(item => item.files)
  ];
  if (typeof window !== 'undefined') window.LabCatalog = exports;
  else if (typeof self !== 'undefined') self.LabCatalog = exports;
})(typeof module !== 'undefined' && module.exports ? module.exports : {});
