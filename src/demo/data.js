/* Curated demo data. All images are inline SVG placeholders, so the demo works offline. */
(function () {
  "use strict";

  function svg(label, c1, c2) {
    const source =
      '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + c1 + '"/><stop offset="1" stop-color="' + c2 + '"/>' +
      "</linearGradient></defs>" +
      '<rect width="640" height="420" fill="url(#g)"/>' +
      '<circle cx="470" cy="120" r="110" fill="rgba(255,255,255,.12)"/>' +
      '<path d="M0 330 C140 220 260 380 420 260 S600 300 640 240 V420 H0Z" fill="rgba(0,0,0,.28)"/>' +
      '<text x="32" y="386" font-family="Arial" font-size="26" fill="rgba(255,255,255,.92)">' + label + "</text>" +
      "</svg>";
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
  }

  const IMG = {
    midjourney: {
      src: svg("Midjourney · synthetic", "#3b1d5e", "#ff5c35"),
      alt: "AI generated concept art, Midjourney",
      filename: "midjourney_00042.png",
      width: 1024,
      height: 1024,
      aiHint: true,
      sourceHint: "Midjourney"
    },
    dalle: {
      src: svg("DALL·E · generated", "#123b4a", "#22c55e"),
      alt: "DALL-E generated thumbnail, synthetic",
      filename: "dalle_thumbnail.png",
      width: 1024,
      height: 1024,
      aiHint: true,
      sourceHint: "DALL-E"
    },
    photo: {
      src: svg("Photo · human", "#2a3340", "#64748b"),
      alt: "A photo from a phone",
      filename: "IMG_2041.jpg",
      width: 640,
      height: 420,
      aiHint: false,
      sourceHint: ""
    },
    thumbnail: {
      src: svg("Human vlog thumbnail", "#402a2a", "#f59e0b"),
      alt: "Vlog thumbnail",
      filename: "vlog_thumb.jpg",
      width: 640,
      height: 360,
      aiHint: false,
      sourceHint: ""
    }
  };

  globalThis.AISlopDemoData = [
    {
      id: "x-1",
      site: "x",
      platform: "X / Twitter",
      author: "@growthguru",
      handle: "growthguru",
      ageDays: 19,
      verified: false,
      defaultAvatar: true,
      postsInFeed: 7,
      duplicateText: false,
      bio: "AI growth tips | follow for more",
      text:
        "In today's fast-paced world, it's important to note that AI is not just a tool — it's a mindset.\n\n" +
        "Here are 5 ways to unlock your potential:\n" +
        "1. Leverage AI to streamline your workflow.\n" +
        "2. Build a robust personal brand.\n" +
        "3. Delve into data-driven storytelling.\n" +
        "4. Foster a culture of innovation.\n" +
        "5. Elevate your output with a comprehensive approach.\n\n" +
        "In conclusion, the future belongs to those who embrace change. 🚀",
      images: [],
      video: null,
      style: "x"
    },
    {
      id: "x-2",
      site: "x",
      platform: "X / Twitter",
      author: "@dima_codes",
      handle: "dima_codes",
      ageDays: 1200,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "пишу код, пью кофе, иногда бегаю",
      text:
        "lol idk man, i tried that “AI workflow” thing last week and it broke on the first step 💀\n" +
        "spent 2 hours fixing some bullshit, then just did it by hand in 15 min. classic.",
      images: [{ element: null, src: IMG.photo.src, alt: IMG.photo.alt, filename: IMG.photo.filename, width: 640, height: 420, aiHint: false, sourceHint: "" }],
      video: null,
      style: "x"
    },
    {
      id: "x-3",
      site: "x",
      platform: "X / Twitter",
      author: "@prompt_king",
      handle: "prompt_king",
      ageDays: 300,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "Midjourney prompts daily. AI artist.",
      text: "New drop. Prompt in comments. Midjourney v7, 1024×1024, no edits.",
      images: [{ element: null, src: IMG.midjourney.src, alt: IMG.midjourney.alt, filename: IMG.midjourney.filename, width: 1024, height: 1024, aiHint: true, sourceHint: "Midjourney" }],
      video: null,
      style: "x"
    },
    {
      id: "x-4",
      site: "x",
      platform: "X / Twitter",
      author: "@user847291635",
      handle: "user847291635",
      ageDays: 6,
      verified: false,
      defaultAvatar: true,
      postsInFeed: 9,
      duplicateText: true,
      bio: "automated AI bot | follow back",
      text: "Great point! 🔥 Follow me for more AI tips and daily growth hacks. #AI #Growth #Mindset",
      images: [],
      video: null,
      style: "x"
    },
    {
      id: "r-1",
      site: "reddit",
      platform: "Reddit",
      author: "u/helpful_ai",
      handle: "helpful_ai",
      ageDays: 34,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 2,
      duplicateText: false,
      bio: "",
      text:
        "How do you stay productive while working from home?\n\n" +
        "It is important to note that productivity is a multifaceted concept. A comprehensive approach includes:\n" +
        "- a dedicated workspace;\n" +
        "- a consistent morning routine;\n" +
        "- regular breaks and physical activity.\n\n" +
        "Moreover, it's crucial to leverage time-blocking and foster a culture of focus. In conclusion, small habits compound into significant results.",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "r-2",
      site: "reddit",
      platform: "Reddit",
      author: "u/kolya_zh",
      handle: "kolya_zh",
      ageDays: 2100,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "",
      text:
        "ну хз, у меня продуктивность растёт только когда дедлайн уже горит. сижу с 9 до 18, " +
        "половину времени туплю в ютуб, потом за 40 минут делаю всё. " +
        "пробовал эти ваши тайм-блоки — через два дня забил. короче, всё индивидуально.",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "r-3",
      site: "reddit",
      platform: "Reddit",
      author: "u/productivity_pro",
      handle: "productivity_pro",
      ageDays: 51,
      verified: false,
      defaultAvatar: true,
      postsInFeed: 5,
      duplicateText: true,
      bio: "AI-powered productivity tips",
      text:
        "The Ultimate 2026 Productivity System (AI Edition)\n\n" +
        "In today's digital age, it's essential to build a seamless workflow. First and foremost, unlock the power of automation. " +
        "Additionally, leverage AI to optimize your calendar. Furthermore, cultivate a robust framework for deep work.\n\n" +
        "What are your thoughts? Let me know if you have any questions!",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "r-c1",
      site: "reddit",
      kind: "comment",
      depth: 1,
      platform: "Reddit",
      author: "u/ai_recipe_bot",
      handle: "ai_recipe_bot",
      ageDays: 14,
      verified: false,
      defaultAvatar: true,
      postsInFeed: 6,
      duplicateText: true,
      bio: "AI recipes bot",
      text:
        "It's important to note that this recipe is a multifaceted process. Moreover, a comprehensive approach helps you leverage cutting-edge techniques. " +
        "First and foremost, ensure a robust framework for spice blending. In conclusion, unlock the full potential of your kitchen.",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "r-c2",
      site: "reddit",
      kind: "comment",
      depth: 2,
      platform: "Reddit",
      author: "u/kolya_zh",
      handle: "kolya_zh",
      ageDays: 2100,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "",
      text:
        "ну хз, я делал по этому рецепту, получилось норм, но я добавил больше специй. " +
        "короче, главное не бояться и пробовать по вкусу. у меня ушло где-то час, не больше.",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "r-4",
      site: "reddit",
      platform: "Reddit",
      author: "u/short_comment",
      handle: "short_comment",
      ageDays: 900,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "",
      text: "Согласен.",
      images: [],
      video: null,
      style: "reddit"
    },
    {
      id: "y-1",
      site: "youtube",
      platform: "YouTube",
      author: "Future Mindset",
      handle: "Future Mindset",
      ageDays: 120,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 3,
      duplicateText: false,
      bio: "AI, productivity, success",
      text:
        "AI Revolution 2026: Unlock the Future of Work\n" +
        "In this video, we delve into the comprehensive AI landscape and explore how to leverage cutting-edge tools to elevate your career. " +
        "Whether you're a beginner or a pro, this is a game-changer.\n" +
        "Altered or synthetic content",
      images: [{ element: null, src: IMG.dalle.src, alt: IMG.dalle.alt, filename: IMG.dalle.filename, width: 1024, height: 1024, aiHint: true, sourceHint: "DALL-E" }],
      video: {
        title: "AI Revolution 2026: Unlock the Future of Work",
        description: "A comprehensive AI landscape guide. Altered or synthetic content.",
        disclosure: "Altered or synthetic content",
        channel: "Future Mindset",
        transcript: "In today's fast-paced world, it's important to note that AI is not just a tool — it's a mindset. Moreover, a comprehensive approach helps you leverage cutting-edge solutions. In conclusion, unlock your potential and foster innovation.",
        aiHint: true
      },
      style: "youtube"
    },
    {
      id: "y-2",
      site: "youtube",
      platform: "YouTube",
      author: "Женя и кофе",
      handle: "Женя и кофе",
      ageDays: 1600,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "влоги, кофе, жизнь",
      text:
        "Я месяц жил без телефона — вот что произошло\n" +
        "Спойлер: первые три дня были адом, потом стало легче. В видео показываю, как я тупил в очереди, " +
        "покупал кофе без приложения и чуть не опоздал на электричку. Снимал на старую камеру, местами трясётся, сорри.",
      images: [{ element: null, src: IMG.thumbnail.src, alt: IMG.thumbnail.alt, filename: IMG.thumbnail.filename, width: 640, height: 360, aiHint: false, sourceHint: "" }],
      video: {
        title: "Я месяц жил без телефона — вот что произошло",
        description: "Личный эксперимент, без AI",
        disclosure: "",
        channel: "Женя и кофе",
        transcript: "первые три дня были адом, потом стало легче. я тупил в очереди, покупал кофе без приложения и чуть не опоздал на электричку. снимал на старую камеру, местами трясётся, сорри.",
        aiHint: false
      },
      style: "youtube"
    },
    {
      id: "y-4",
      site: "youtube",
      platform: "YouTube",
      author: "Data Stories",
      handle: "Data Stories",
      ageDays: 700,
      verified: true,
      defaultAvatar: false,
      postsInFeed: 1,
      duplicateText: false,
      bio: "data journalism",
      text:
        "How migration changed Europe: 6 charts\n" +
        "I spent three weeks cleaning Eurostat data and checking each chart against the source. " +
        "There are limitations: 2025 numbers are preliminary, and some countries report with a delay. " +
        "Sources and the full dataset are in the description.",
      images: [{ element: null, src: IMG.photo.src, alt: "Charts from Eurostat", filename: "eurostat_chart.png", width: 640, height: 420, aiHint: false, sourceHint: "" }],
      video: { title: "How migration changed Europe: 6 charts", description: "Data journalism with sources", disclosure: "", channel: "Data Stories", aiHint: false },
      style: "youtube"
    },
    {
      id: "g-1",
      site: "google",
      platform: "Google",
      author: "productivityhub.example",
      handle: "productivityhub.example",
      ageDays: null,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 0,
      duplicateText: false,
      bio: "",
      text:
        "The Ultimate Guide to AI Productivity in 2026\n" +
        "In today's fast-paced world, it's important to note that AI can transform your workflow. " +
        "This comprehensive guide explores how to leverage cutting-edge tools to unlock your potential. " +
        "In conclusion, a robust AI strategy is a game-changer for modern teams.",
      images: [],
      video: null,
      style: "google"
    },
    {
      id: "g-2",
      site: "google",
      platform: "Google",
      author: "reddit.com",
      handle: "reddit.com",
      ageDays: null,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 0,
      duplicateText: false,
      bio: "",
      text:
        "r/productivity — What actually helped me stop procrastinating?\n" +
        "I tried five apps and honestly the only thing that worked was deleting Reddit from my phone and using a paper notebook. " +
        "Not sexy, but it works. Curious what helped you guys.",
      images: [],
      video: null,
      style: "google"
    },
    {
      id: "g-3",
      site: "google",
      platform: "Google",
      author: "forum.example",
      handle: "forum.example",
      ageDays: null,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 0,
      duplicateText: false,
      bio: "",
      text:
        "How do you deal with procrastination? — Forum thread\n" +
        "Short answer: I don't. Long answer: I set a timer for 10 minutes and usually keep going after it rings. " +
        "Sometimes it doesn't work. That's it, no system.",
      images: [],
      video: null,
      style: "google"
    },
    {
      id: "g-4",
      site: "google",
      platform: "Google",
      author: "aisecrets.example",
      handle: "aisecrets.example",
      ageDays: null,
      verified: false,
      defaultAvatar: false,
      postsInFeed: 0,
      duplicateText: false,
      bio: "",
      text:
        "10 AI Hacks That Will Change Your Life Forever\n" +
        "Are you ready to unlock the power of artificial intelligence? Moreover, these seamless strategies will elevate your productivity. " +
        "Delve into our comprehensive list and discover a myriad of possibilities. Don't miss out!",
      images: [],
      video: null,
      style: "google"
    }
  ];
})();
