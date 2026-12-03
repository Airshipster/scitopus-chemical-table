import { familyNames, rate, sortVideos, filterVideos, groupVideos, plural, createPreviewPicker, mergeSupplementalVideos } from "./model.mjs";

import { findThumbnailMatte } from "./thumbnails.mjs";

import { createPlayback } from "./playback.mjs";

const $ = s => document.querySelector(s);

const baseUrl = new URL("./", import.meta.url);

const fmt = new Intl.NumberFormat("ru-RU");

const decimal = new Intl.NumberFormat("ru-RU", {
    maximumFractionDigits: 2
});

const date = new Intl.DateTimeFormat("ru-RU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Baku"
});

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[c]));

const validId = s => /^[\w-]{11}$/.test(s);

const countLabel = n => `${fmt.format(n)} видео`;

const authorLabel = n => `${fmt.format(n)} ${plural(n, "автор", "автора", "авторов")}`;



const humanDate = s => s && Number.isFinite(Date.parse(s)) ? date.format(new Date(s)) : "дата неизвестна";

const pickPreview = createPreviewPicker();

const thumbnailCrops = new Map;

let data, groups, channels, activeSymbol = null, featureSymbol = null, featureVideo = null, visibleLimit = 24, lastFocus = null;

let activeVideos = [], videoObserver = null, hoveredCell = null;

let musicAudio = null, musicPlayback = null, elementChoices = [];

const state = {
    query: "",
    channel: "",
    metric: "engagement",
    view: "table",
    tableZoom: "fit"
};

function color(e) {
    return `--family-color:var(--${e.family})`;
}

function avatar(c) {
    return `<span class="avatar"><span aria-hidden="true">${esc(c?.title?.slice(0, 1) || "·")}</span>${c?.avatarUrl ? `<img src="${esc(c.avatarUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ""}</span>`;
}

function thumbnail(v) {
    return v.portraitThumbnailUrl || v.thumbnailUrl || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`;
}

function thumbnailImage(v) {
    return `<span class="thumbnail-content"><img src="${esc(thumbnail(v))}" alt="Превью: ${esc(v.title)}" loading="lazy" width="640" height="480" crossorigin="anonymous" data-thumbnail${v.portraitThumbnailUrl ? ` data-fallback="${esc(v.thumbnailUrl)}"` : ""}></span>`;
}

function frameThumbnail(img) {
    const host = img.closest(".poster-button,.feature-poster");
    if (!host || !img.naturalWidth) return;
    try {
        let crop = thumbnailCrops.get(img.src);
        if (crop === undefined) {
            const canvas = document.createElement("canvas");
            canvas.width = canvas.height = 64;
            const ctx = canvas.getContext("2d", {
                willReadFrequently: true
            });
            ctx.drawImage(img, 0, 0, 64, 64);
            const pixels = ctx.getImageData(0, 0, 64, 64).data;
            crop = findThumbnailMatte(pixels, 64, 64);
            thumbnailCrops.set(img.src, crop);
        }
        if (!crop && img.naturalWidth < img.naturalHeight) crop = {
            left: 0,
            top: 0,
            width: 1,
            height: 1
        };
        if (!crop) return;
        const ratio = img.naturalWidth * crop.width / (img.naturalHeight * crop.height);
        for (const [key, value] of Object.entries({
            "crop-left": crop.left,
            "crop-top": crop.top,
            "crop-width": crop.width,
            "crop-height": crop.height,
            "thumb-ratio": ratio
        })) host.style.setProperty("--" + key, value);
        host.style.setProperty("--thumb-url", `url("${img.src}")`);
        host.classList.add("has-crop");
        host.classList.toggle("has-matte", Math.abs(ratio - 16 / 9) > .02);
    } catch {}
}

function renderTable() {
    const labels = Array.from({
        length: 18
    }, (_, i) => `<span class="group-label" style="grid-column:${i + 1};grid-row:1" aria-hidden="true">${i + 1}</span>`).join("");
    const cells = data.elements.map(e => `<button class="element" data-symbol="${e.symbol}" style="${color(e)};grid-column:${e.col};grid-row:${e.row <= 7 ? e.row + 1 : e.row + 2}"><span class="atomic-number">${e.number}</span><strong class="symbol">${e.symbol}</strong><span class="element-name">${e.name}</span><span class="video-count"></span></button>`).join("");
    $("#periodic-table").innerHTML = labels + cells + '<div class="series-placeholder" style="grid-column:3;grid-row:7"><strong>57–71</strong><span>Лантаноиды</span></div><div class="series-placeholder" style="grid-column:3;grid-row:8"><strong>89–103</strong><span>Актиноиды</span></div><span class="series-label" style="grid-column:1/4;grid-row:10">Лантаноиды</span><span class="series-label" style="grid-column:1/4;grid-row:11">Актиноиды</span><button class="table-feature" id="table-feature" hidden></button>';
    $("#legend").innerHTML = Object.entries(familyNames).map(([id, name]) => `<span class="legend-item" style="--family-color:var(--${id})">${name}</span>`).join("");
}

function renderFeature(symbol = featureSymbol, advance = false) {
    if (!symbol) return;
    const e = data.elements.find(e => e.symbol === symbol), videos = groups.get(symbol) ?? [];
    if (!e) return;
    if (advance || symbol !== featureSymbol || !videos.some(v => v.id === featureVideo?.id)) featureVideo = pickPreview(symbol, videos);
    featureSymbol = symbol;
    const feature = $("#table-feature"), v = featureVideo;
    feature.hidden = false;
    feature.tabIndex = -1;
    feature.dataset.symbol = symbol;
    feature.style.setProperty("--family-color", `var(--${e.family})`);
    feature.setAttribute("aria-label", `Открыть ${e.name}: ${countLabel(videos.length)}`);
    feature.innerHTML = `<div class="feature-copy"><div class="feature-heading"><span class="feature-symbol">${e.symbol}</span><div><small>Исследуйте элемент</small><strong>${e.name}</strong><small>${countLabel(videos.length)} / ${authorLabel(new Set(videos.map(v => v.channelId)).size)}</small></div></div>${v ? `<p>${esc(v.title)}</p><span class="feature-channel">${esc(channels.get(v.channelId)?.title || v.channel)}</span>` : "<p>Здесь появятся видео об этом элементе</p>"}</div>${v ? `<span class="feature-poster">${thumbnailImage(v)}</span>` : '<span class="feature-empty" aria-hidden="true">' + e.symbol + "</span>"}`;
}

function hideFeature() {
    featureSymbol = null;
    featureVideo = null;
    hoveredCell = null;
    const feature = $("#table-feature");
    if (!feature) return;
    feature.hidden = true;
    feature.replaceChildren();
    feature.removeAttribute("data-symbol");
    feature.removeAttribute("aria-label");
}

function renderAuthors() {
    const counts = new Map;
    for (const v of filterVideos(data, {
        ...state,
        channel: ""
    })) counts.set(v.channelId, (counts.get(v.channelId) || 0) + 1);
    const total = [ ...counts.values() ].reduce((a, b) => a + b, 0);
    const options = [ {
        id: "",
        title: "Все авторы"
    }, ...[ ...data.channels ].sort((a, b) => a.title.localeCompare(b.title, "ru")) ];
    $("#author-options").innerHTML = options.map(c => `<button type="button" role="option" aria-label="${esc(c.title)}, ${countLabel(c.id ? counts.get(c.id) || 0 : total)}" aria-selected="${state.channel === c.id}" data-author="${c.id}"><span>${esc(c.title)}</span><span class="author-count">${fmt.format(c.id ? counts.get(c.id) || 0 : total)}</span></button>`).join("");
    const selected = channels.get(state.channel);
    $("#author-value").innerHTML = `<span>${esc(selected?.title || "Все авторы")}</span><span class="author-count">${fmt.format(selected ? counts.get(selected.id) || 0 : total)}</span>`;
}

function fitTable() {
    const table = $("#periodic-table");
    if (!data || state.view !== "table") return;
    const mobile = window.innerWidth < 760;
    const width = mobile ? 1040 : table.clientWidth;
    const cellWidth = (width - 17 * 5) / 18;
    const remaining = window.innerHeight - table.getBoundingClientRect().top - window.scrollY - 24;
    const cellHeight = mobile ? 68 : Math.max(32, Math.min(cellWidth * 1.16, (remaining - 22 - 16 - 10 * 5) / 9));
    table.style.setProperty("--cell-h", `${cellHeight}px`);
    table.style.setProperty("--cell-w", `${cellWidth}px`);
    const number = table.querySelector(".atomic-number");
    if (number) {
        const ctx = document.createElement("canvas").getContext("2d"), family = getComputedStyle(number).fontFamily;
        const inset = Math.max(2, Math.min(5, cellWidth * .05));
        table.style.setProperty("--cell-meta-inset", `${inset}px`);
        const nameSize = Math.min(14, Math.max(9, cellWidth * .17), Math.max(8, cellHeight * .26));
        table.querySelectorAll(".element-name").forEach(name => {
            ctx.font = `12px ${family}`;
            const fit = 12 * (cellWidth - 2) / ctx.measureText(name.textContent).width;
            const size = Math.min(nameSize, fit), cell = name.closest(".element");
            cell.style.setProperty("--cell-label-size", `${size}px`);
            ctx.font = `${size}px ${family}`;
            const regular = ctx.measureText(cell.querySelector(".atomic-number").textContent).width + ctx.measureText("Видео: ").width;
            ctx.font = `700 ${size}px ${family}`;
            const headerWidth = regular + ctx.measureText(cell.querySelector(".video-count strong").textContent).width;
            cell.style.setProperty("--cell-meta-scale", String(Math.min(1, (cellWidth - inset * 2 - 2) / headerWidth)));
        });
    }
    const scaler = $("#table-scaler"), shell = $("#table-shell");
    if (mobile) {
        const box = getComputedStyle(shell), available = Math.max(1, shell.clientWidth - (parseFloat(box.paddingLeft) || 0) - (parseFloat(box.paddingRight) || 0));
        const scale = state.tableZoom === "fit" ? Math.min(1, available / table.offsetWidth) : 1;
        table.style.transform = `scale(${scale})`;
        scaler.style.width = `${Math.ceil(table.offsetWidth * scale)}px`;
        scaler.style.height = `${Math.ceil(table.offsetHeight * scale)}px`;
    } else {
        table.style.removeProperty("transform");
        scaler.style.removeProperty("width");
        scaler.style.removeProperty("height");
    }
    document.querySelectorAll("[data-table-zoom]").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.tableZoom === state.tableZoom)));
}

function fitList() {
    if (!data) return;
    const list = $("#element-list"), sample = list.querySelector(".element");
    if (!sample) return;
    const ctx = document.createElement("canvas").getContext("2d");
    const width = (selector, strings) => {
        const s = getComputedStyle(sample.querySelector(selector));
        ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        return Math.ceil(Math.max(...strings.map(text => ctx.measureText(text).width)));
    };
    const atomic = width(".atomic-number", [ "118" ]), symbol = width(".symbol", data.elements.map(e => e.symbol));
    const name = width(".element-name", data.elements.map(e => e.name));
    const count = width(".video-count strong", [ fmt.format(Math.max(9999, ...[ ...groups.values() ].map(v => v.length))) ]) + width(".video-count", [ " видео" ]);
    const available = list.parentElement.clientWidth, total = atomic + symbol + name + count + 24 + 24 + 4;
    for (const [key, value] of Object.entries({
        "list-cell-min": Math.min(available, total),
        "list-atomic": atomic,
        "list-symbol": symbol,
        "list-count": count
    })) list.style.setProperty("--" + key, value + "px");
}

function fitCatalogue() {
    fitTable();
    fitList();
}

function update() {
    if (!data) return;
    const videos = filterVideos(data, state);
    groups = groupVideos(data.elements, videos, state.query);
    const coverage = [ ...groups.values() ].filter(v => v.length).length, active = Boolean(state.query || state.channel);
    const channelCount = new Set(videos.map(v => v.channelId)).size;
    $("#video-total").textContent = String(videos.length);
    $("#channel-total").textContent = String(channelCount);
    $("#element-total").textContent = `${coverage} из ${data.elements.length}`;
    $("#filter-status").textContent = `${countLabel(videos.length)} о ${coverage} ${plural(coverage, "элементе", "элементах", "элементах")}${active ? " по выбранным фильтрам" : ""}`;
    $("#reset-all").hidden = !active;
    document.querySelectorAll("#periodic-table .element").forEach(b => {
        const n = groups.get(b.dataset.symbol).length, e = data.elements.find(e => e.symbol === b.dataset.symbol);
        b.dataset.empty = String(n === 0);
        b.classList.toggle("dimmed", active && n === 0);
        b.querySelector(".video-count").innerHTML = `Видео: <strong>${fmt.format(n)}</strong>`;
        b.setAttribute("aria-label", `${e.name}, ${e.symbol}, ${countLabel(n)}`);
    });
    const list = data.elements.filter(e => !active || groups.get(e.symbol).length);
    $("#element-list").innerHTML = list.map(e => `<button class="element" data-symbol="${e.symbol}" data-empty="${groups.get(e.symbol).length === 0}" style="${color(e)}" aria-label="${e.name}, ${countLabel(groups.get(e.symbol).length)}"><span class="atomic-number">${e.number}</span><strong class="symbol">${e.symbol}</strong><span class="element-name">${e.name}</span><span class="video-count"><strong>${fmt.format(groups.get(e.symbol).length)}</strong> видео</span></button>`).join("");
    $("#no-results").hidden = Boolean(videos.length);
    $("#table-shell").hidden = state.view !== "table";
    $("#table-zoom").hidden = state.view !== "table";
    $("#element-list").hidden = state.view !== "list" || !videos.length;
    document.querySelector(".mobile-hint").hidden = state.view !== "table";
    renderAuthors();
    renderFeature(featureSymbol);
    fitCatalogue();
    if (activeSymbol) renderVideos();
}

function badge(v) {
    const metric = state.metric === "likes" ? "likes" : "engagement", value = rate(v, metric), label = metric === "likes" ? "Лояльность" : "Вовлечённость", percentage = value === null ? "нет данных" : decimal.format(value) + "%";
    return `<span class="rate-badge" title="${label}: ${percentage}" aria-label="${label}: ${percentage}">${value === null ? "—" : percentage}</span>`;
}

function poster(v) {
    return `<button class="poster-button" data-play="${v.id}" aria-label="Смотреть: ${esc(v.title)}">${thumbnailImage(v)}<span class="play-triangle" aria-hidden="true"></span></button>`;
}

function syncMusicControl() {
    const button = $("#music-stop"), host = document.querySelector("dialog[open]") || document.body;
    button.hidden = !musicAudio || musicAudio.paused || musicAudio.ended;
    if (button.parentElement !== host) host.append(button);
}

function stopMusic() {
    if (musicPlayback) musicPlayback.stop(); else syncMusicControl();
}

function prepareMusic() {
    if (!musicAudio) {
        musicAudio = document.createElement("audio");
        musicAudio.id = "music-audio";
        musicAudio.preload = "auto";
        musicAudio.hidden = true;
        musicAudio.volume = .55;
        for (const [file, type, version] of [ [ "hoc.webm", 'audio/webm; codecs="opus"', "ab3c9cdb0c13" ], [ "hoc.m4a", 'audio/mp4; codecs="mp4a.40.2"', "f34ced207cfb" ] ]) {
            const source = document.createElement("source");
            source.src = new URL("assets/" + file + "?v=" + version, baseUrl);
            source.type = type;
            musicAudio.append(source);
        }
        musicPlayback = createPlayback(musicAudio, {
            onChange: syncMusicControl
        });
        document.body.append(musicAudio);
        musicAudio.load();
    }
    return musicAudio;
}

function playMusic() {
    prepareMusic();
    musicPlayback.play();
}

function rememberElementChoice(symbol) {
    elementChoices.push(symbol);
    if (elementChoices.length > 3) elementChoices.shift();
    if (elementChoices.slice(-2).join(",") === "H,O") prepareMusic();
    if (elementChoices.join(",") === "H,O,C") {
        elementChoices = [];
        playMusic();
        return true;
    }
    return false;
}

function player(v) {
    stopMusic();
    return `<iframe src="https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&amp;rel=0&amp;playsinline=1" title="${esc(v.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
}



function card(v) {
    const c = channels.get(v.channelId);
    return `<article class="video-card" data-video="${v.id}"><div class="video-frame"><div class="video-media">${poster(v)}</div>${badge(v)}</div><h3><a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">${esc(v.title)}</a></h3><div class="video-channel"><a class="channel-link" href="https://www.youtube.com/channel/${v.channelId}" target="_blank" rel="noopener">${avatar(c)}<span>${esc(c?.title || v.channel)}</span></a><time datetime="${esc(v.publishedAt)}">${humanDate(v.publishedAt)}</time></div></article>`;
}

function renderAuthorMaterials(symbol) {
    const root = $("#author-materials"), host = $("#author-material-list"), count = $("#author-materials-count");
    const keepOpen = root.dataset.symbol === symbol && root.open;
    const source = data.supplementalMaterials || {}, items = (source.files || []).filter(item => item.elements?.includes(symbol));
    if (!items.length) {
        root.hidden = true;
        root.open = false;
        root.removeAttribute("data-symbol");
        host.replaceChildren();
        count.textContent = "";
        return 0;
    }
    const markup = items.map(item => {
        if (item.type === "youtube" && validId(item.id)) return `<article class="author-material author-material-youtube"><a class="author-material-thumb" href="https://www.youtube.com/watch?v=${item.id}" target="_blank" rel="noopener noreferrer"><img src="https://i.ytimg.com/vi/${item.id}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360"></a><div class="author-material-copy"><a class="author-material-title" href="https://www.youtube.com/watch?v=${item.id}" target="_blank" rel="noopener noreferrer">${esc(item.title)}</a><p>${esc(item.channel || "YouTube")} · дополнительная ссылка с сайта автора</p></div></article>`;
        if (item.type === "yandex-video") {
            let safeUrl = "";
            try {
                const url = new URL(item.url);
                if (url.protocol === "https:" && url.hostname === "disk.yandex.ru") safeUrl = url.href;
            } catch {}
            if (!safeUrl) return "";
            const size = Number.isSafeInteger(item.sizeBytes) && item.sizeBytes > 0 ? `${decimal.format(item.sizeBytes / 1e9)} ГБ` : "MP4";
            return `<article class="author-material author-material-file"><span class="author-material-file-icon" aria-hidden="true">MP4</span><div class="author-material-copy"><strong class="author-material-title">${esc(item.title)}</strong><p>${esc(item.fileName)} · ${size}</p></div><a class="author-material-open" href="${esc(safeUrl)}" target="_blank" rel="noopener noreferrer">Открыть на Яндекс Диске</a></article>`;
        }
        return "";
    }).join("");
    host.innerHTML = markup;
    root.hidden = !markup;
    root.dataset.symbol = symbol;
    root.open = keepOpen;
    count.textContent = `${fmt.format(items.length)} ${plural(items.length, "материал", "материала", "материалов")}`;
    return markup ? items.length : 0;
}

function syncVideoLoading() {
    const more = visibleLimit < activeVideos.length;
    $("#video-sentinel").hidden = !more;
    $("#more-videos").hidden = !more || "IntersectionObserver" in window;
    $("#video-load-status").textContent = `Показано ${fmt.format(visibleLimit)} из ${countLabel(activeVideos.length)}`;
    if (!more) videoObserver?.disconnect();
}

function loadMoreVideos() {
    if (!activeSymbol || !$("#element-dialog").open || visibleLimit >= activeVideos.length) return;
    const next = activeVideos.slice(visibleLimit, visibleLimit + 24);
    $("#video-list").insertAdjacentHTML("beforeend", next.map(card).join(""));
    visibleLimit += next.length;
    syncVideoLoading();
}

function renderVideos() {
    videoObserver?.disconnect();
    const e = data.elements.find(e => e.symbol === activeSymbol);
    if (!e) return;
    const videos = activeVideos = sortVideos(groups.get(e.symbol) || [], state.metric, e.symbol);
    visibleLimit = Math.min(visibleLimit, videos.length);
    $("#element-count").textContent = `${countLabel(videos.length)} / ${authorLabel(new Set(videos.map(v => v.channelId)).size)}`;
    $("#dialog-metric").value = state.metric;
    $("#video-list").innerHTML = videos.slice(0, visibleLimit).map(card).join("");
    const authorMaterialCount = renderAuthorMaterials(e.symbol);
    syncVideoLoading();
    if ("IntersectionObserver" in window && visibleLimit < videos.length) {
        videoObserver = new IntersectionObserver(entries => {
            if (entries.some(entry => entry.isIntersecting)) loadMoreVideos();
        }, {
            root: $("#element-scroll"),
            rootMargin: "500px 0px",
            threshold: 0
        });
        videoObserver.observe($("#video-sentinel"));
    }
    $("#element-empty").hidden = Boolean(videos.length || authorMaterialCount);
    $("#element-empty p").textContent = state.query || state.channel ? "С выбранными фильтрами совпадений нет. Закройте подборку и измените фильтры." : "В названиях и описаниях проверенных роликов не нашлось упоминаний этого элемента.";
}

function openElement(symbol, changeUrl = true) {
    const e = data?.elements.find(e => e.symbol === symbol);
    if (!e) return;
    activeSymbol = symbol;
    visibleLimit = 24;
    lastFocus = document.activeElement;
    $("#element-heading").innerHTML = `<div class="element-badge" style="${color(e)}"><small>${e.number}</small><strong>${e.symbol}</strong></div><div class="element-title-wrap"><p class="eyebrow">${familyNames[e.family]}</p><h2 id="element-title">${e.name}</h2><p>Видео химических блогеров</p></div><button id="share-element" class="text-button share">Скопировать ссылку</button>`;
    renderVideos();
    if (!$("#element-dialog").open) {
        $("#element-dialog").showModal();
        document.body.style.overflow = "hidden";
    }
    syncMusicControl();
    $("#element-scroll").scrollTop = 0;
    $("#element-close").focus({
        preventScroll: true
    });
    if (changeUrl) history.replaceState(null, "", "#" + e.symbol);
}

function closeElement() {
    videoObserver?.disconnect();
    videoObserver = null;
    activeVideos = [];
    $("#video-list").innerHTML = "";
    $("#author-material-list").replaceChildren();
    $("#author-materials").hidden = true;
    $("#author-materials").open = false;
    $("#author-materials").removeAttribute("data-symbol");
    $("#author-materials-count").textContent = "";
    $("#video-sentinel").hidden = true;
    $("#more-videos").hidden = true;
    $("#video-load-status").textContent = "";
    activeSymbol = null;
    document.body.style.overflow = "";
    if (location.hash) history.replaceState(null, "", location.pathname + location.search);
    lastFocus?.focus?.({
        preventScroll: true
    });
    syncMusicControl();
}

async function refreshAvatars() {
    try {
        const r = await fetch(new URL("api/channel-avatars", baseUrl));
        if (!r.ok) return;
        const fresh = await r.json();
        for (const c of fresh.channels) {
            if (channels.has(c.id)) channels.get(c.id).avatarUrl = c.avatarUrl;
        }
        document.querySelectorAll(".channel-link").forEach(link => {
            const c = channels.get(link.href.split("/").at(-1)), img = link.querySelector("img");
            if (img && c?.avatarUrl) img.src = c.avatarUrl;
        });
    } catch {}
}

async function load() {
    $("#loading").hidden = false;
    $("#error").hidden = true;
    try {
        const [r, portraitResponse] = await Promise.all([ fetch(new URL("data/catalog.json", baseUrl)), fetch(new URL("data/portrait-thumbnails.json", baseUrl)).catch(() => null) ]);
        if (!r.ok) throw Error("catalog");
        data = mergeSupplementalVideos(await r.json());
        const portraits = portraitResponse?.ok ? await portraitResponse.json().catch(() => ({
            urls: {}
        })) : {
            urls: {}
        };
        for (const v of data.videos) if (portraits.urls?.[v.id]) v.portraitThumbnailUrl = portraits.urls[v.id];
        if (data.elements.length !== 118 || !data.videos.every(v => validId(v.id))) throw Error("catalog schema");
        channels = new Map(data.channels.map(c => [ c.id, c ]));
        $("#about-data").textContent = `Обновлено ${humanDate(data.meta.fetchedAt).replace(/\.$/, "")}. Проверено ${fmt.format(data.meta.scannedVideos)} публичных видео из ${data.channels.length} каналов. В подборку вошли ${countLabel(data.videos.length)} с упоминаниями ${data.meta.coveredElements} элементов. ${countLabel(data.meta.descriptionOnlyVideos)} добавлены благодаря описаниям. Новые публикации после этой даты появятся при следующем обновлении каталога.`;
        $("#author-materials-about").textContent = `${fmt.format(data.meta.externalYandexVideos || 0)} MP4-файлов открываются на исходной площадке; копии на SciTopus не хранятся.`;
        renderTable();
        update();
        $("#loading").hidden = true;
        requestAnimationFrame(fitCatalogue);
        refreshAvatars();
        if (location.hash) openElement(decodeURIComponent(location.hash.slice(1)), false);
    } catch (error) {
        $("#loading").hidden = true;
        $("#table-shell").hidden = true;
        $("#error").hidden = false;
        $("#filter-status").textContent = "Каталог недоступен";
        console.error("Не удалось загрузить каталог", error);
    }
}

$("#search").addEventListener("input", e => {
    state.query = e.target.value;
    
    update();
});

$("#author-options").addEventListener("click", e => {
    const option = e.target.closest("[data-author]");
    if (!option) return;
    state.channel = option.dataset.author;
    $("#author-picker").open = false;
    update();
    $("#author-picker summary").focus();
});

$("#author-options").addEventListener("keydown", e => {
    const options = [ ...e.currentTarget.querySelectorAll("button") ], i = options.indexOf(document.activeElement);
    if ([ "ArrowDown", "ArrowUp", "Home", "End" ].includes(e.key)) {
        e.preventDefault();
        options[e.key === "Home" ? 0 : e.key === "End" ? options.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + options.length) % options.length].focus();
    }
    if (e.key === "Escape") {
        $("#author-picker").open = false;
        $("#author-picker summary").focus();
    }
});

$("#author-picker").addEventListener("toggle", () => {
    if ($("#author-picker").open) $('#author-options [aria-selected="true"]').focus();
});

document.addEventListener("click", e => {
    if (!e.target.closest("#author-picker")) $("#author-picker").open = false;
});

function changeMetric(value) {
    state.metric = value;
    $("#metric").value = value;
    $("#dialog-metric").value = value;
    if (activeSymbol) renderVideos();
}

$("#metric").addEventListener("change", e => changeMetric(e.target.value));

$("#dialog-metric").addEventListener("change", e => changeMetric(e.target.value));

document.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => {
    state.view = b.dataset.view;
    document.querySelectorAll("[data-view]").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    update();
}));

document.querySelectorAll("[data-table-zoom]").forEach(button => button.addEventListener("click", () => {
    state.tableZoom = button.dataset.tableZoom;
    $("#table-shell").scrollLeft = 0;
    fitTable();
}));

function reset() {
    state.query = "";
    state.channel = "";
    $("#search").value = "";
    update();
}

$("#reset").addEventListener("click", reset);

$("#reset-all").addEventListener("click", reset);

$("#retry").addEventListener("click", load);

document.addEventListener("click", async e => {
    const cell = e.target.closest("[data-symbol]");
    if (cell) {
        if (rememberElementChoice(cell.dataset.symbol)) {
            hideFeature();
            return;
        }
        openElement(cell.dataset.symbol);
        return;
    }
    const play = e.target.closest("[data-play]");
    if (play) {
        const id = play.dataset.play, v = data.videos.find(v => v.id === id);
        if (!v || !validId(id)) return;
        document.querySelectorAll(".video-media iframe").forEach(f => {
            const old = data.videos.find(v => v.id === f.closest("[data-video]").dataset.video);
            f.parentElement.innerHTML = poster(old);
        });
        play.closest(".video-media").innerHTML = player(v);
    }
    if (e.target.closest("#more-videos")) loadMoreVideos();
    if (e.target.closest("#share-element")) {
        try {
            await navigator.clipboard.writeText(location.href);
            e.target.textContent = "Ссылка скопирована";
        } catch {
            e.target.textContent = "Ссылка в адресной строке";
        }
    }
});

$("#periodic-table").addEventListener("pointermove", e => {
    const b = e.target.closest(".element");
    if (b === hoveredCell) return;
    if (!b) {
        hideFeature();
        return;
    }
    hoveredCell = b;
    renderFeature(b.dataset.symbol, true);
});

$("#periodic-table").addEventListener("pointerout", e => {
    const b = e.target.closest(".element"), next = e.relatedTarget?.closest?.(".element");
    if (b && (!next || !e.currentTarget.contains(next))) hideFeature();
});

$("#periodic-table").addEventListener("pointerleave", hideFeature);

$("#periodic-table").addEventListener("focusin", e => {
    const b = e.target.closest(".element");
    if (b && b.matches(":focus-visible")) renderFeature(b.dataset.symbol, true);
});

$("#periodic-table").addEventListener("focusout", e => {
    const next = e.relatedTarget?.closest?.(".element");
    if (e.target.closest(".element") && (!next || !e.currentTarget.contains(next))) hideFeature();
});

$("#element-close").addEventListener("click", () => $("#element-dialog").close());

$("#element-dialog").addEventListener("close", closeElement);

function dismissBackdrop(e) {
    if (e.target !== e.currentTarget) return;
    const r = e.target.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
}

$("#element-dialog").addEventListener("click", dismissBackdrop);

$("#bulum-close").addEventListener("click", () => $("#bulum-dialog").close());

$("#bulum-dialog").addEventListener("close", () => {
    $("#bulum-player").replaceChildren();
    $("#bulum-author").replaceChildren();
    document.body.style.overflow = "";
    $("#search").focus({
        preventScroll: true
    });
});

$("#bulum-dialog").addEventListener("close", syncMusicControl);

$("#bulum-dialog").addEventListener("click", dismissBackdrop);

$("#about-open").addEventListener("click", () => {
    $("#about-dialog").showModal();
    document.body.style.overflow = "hidden";
    $("#about-close").focus({
        preventScroll: true
    });
    syncMusicControl();
});

$("#about-close").addEventListener("click", () => $("#about-dialog").close());

$("#about-dialog").addEventListener("close", () => {
    document.body.style.overflow = "";
    syncMusicControl();
});

$("#about-dialog").addEventListener("click", dismissBackdrop);

$("#music-stop").addEventListener("click", stopMusic);

function syncThemeButton() {
    const dark = document.documentElement.dataset.theme === "dark", label = dark ? "Включить светлую тему" : "Включить тёмную тему";
    $("#theme").setAttribute("aria-label", label);
    $("#theme").title = label;
    $("#theme").setAttribute("aria-pressed", String(dark));
}

$("#theme").addEventListener("click", () => {
    const theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    try {
        localStorage.setItem("scitopus-periodic-theme", theme);
    } catch {}
    syncThemeButton();
});

syncThemeButton();

window.addEventListener("resize", fitCatalogue);

document.fonts.ready.then(fitCatalogue);

window.addEventListener("hashchange", () => {
    const symbol = decodeURIComponent(location.hash.slice(1));
    if (symbol) openElement(symbol, false); else if ($("#element-dialog").open) $("#element-dialog").close();
});

document.addEventListener("load", e => {
    if (e.target instanceof HTMLImageElement && e.target.matches("[data-thumbnail]")) frameThumbnail(e.target);
}, true);

document.addEventListener("error", e => {
    if (!(e.target instanceof HTMLImageElement)) return;
    const image = e.target;
    if (image.dataset.fallback) {
        const fallback = image.dataset.fallback;
        delete image.dataset.fallback;
        image.src = fallback;
        return;
    }
    if (image.closest(".avatar")) image.hidden = true; else if (image.closest(".video-media")) {
        image.closest(".thumbnail-content").hidden = true;
        const fallback = document.createElement("span");
        fallback.className = "image-unavailable";
        fallback.textContent = "Смотреть видео";
        image.closest(".poster-button").append(fallback);
    }
}, true);

load();