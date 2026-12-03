export const familyNames = {
    alkali: "Щелочные металлы",
    alkaline: "Щёлочноземельные",
    transition: "Переходные металлы",
    post: "Постпереходные металлы",
    metalloid: "Полуметаллы",
    nonmetal: "Неметаллы",
    halogen: "Галогены",
    noble: "Благородные газы",
    lanthanide: "Лантаноиды",
    actinide: "Актиноиды"
};

export const normalize = s => String(s ?? "").toLocaleLowerCase("ru").replaceAll("ё", "е").trim();

export function mergeSupplementalVideos(data) {
    const videos = data.videos.map(video => ({
        ...video,
        elements: [ ...video.elements ],
        matches: [ ...video.matches || [] ]
    }));
    const byId = new Map(videos.map(video => [ video.id, video ]));
    const allowed = new Set(data.elements.map(element => element.symbol)), allowedChannels = new Set(data.channels.map(channel => channel.id));
    for (const item of data.supplementalMaterials?.youtube || []) {
        if (!/^[\w-]{11}$/.test(item.id) || !allowedChannels.has(item.channelId) || !Number.isFinite(item.durationSeconds) || item.durationSeconds < 182) continue;
        const symbols = [ ...new Set((item.elements || []).filter(symbol => allowed.has(symbol))) ];
        if (!symbols.length) continue;
        let video = byId.get(item.id);
        if (!video) {
            video = {
                id: item.id,
                channelId: item.channelId,
                channel: item.channel || "",
                title: item.title || item.id,
                publishedAt: item.publishedAt || "",
                duration: item.durationSeconds,
                views: null,
                likes: null,
                comments: null,
                thumbnailUrl: item.thumbnailUrl || `https://i.ytimg.com/vi/${item.id}/hqdefault.jpg`,
                elements: [],
                matches: []
            };
            videos.push(video);
            byId.set(video.id, video);
        }
        for (const symbol of symbols) {
            if (!video.elements.includes(symbol)) video.elements.push(symbol);
            if (!video.matches.some(match => match.symbol === symbol)) video.matches.push({
                symbol: symbol,
                kind: "compound",
                source: "author-site"
            });
        }
    }
    return {
        ...data,
        videos: videos
    };
}

export function rate(video, metric = "engagement") {
    if (!Number.isFinite(video.views) || video.views <= 0 || !Number.isFinite(video.likes)) return null;
    if (metric === "engagement" && !Number.isFinite(video.comments)) return null;
    return (video.likes + (metric === "engagement" ? video.comments : 0)) * 100 / video.views;
}

export function score(video, metric) {
    if (metric === "views") return Number.isFinite(video.views) ? video.views : null;
    if (metric === "newest") {
        const n = Date.parse(video.publishedAt);
        return Number.isFinite(n) ? n : null;
    }
    return rate(video, metric);
}

export function sortVideos(videos, metric = "engagement", symbol = null) {
    return [ ...videos ].sort((a, b) => {
        if (symbol) {
            const group = v => v.matches?.find(m => m.symbol === symbol)?.kind === "element" ? 0 : 1;
            const priority = group(a) - group(b);
            if (priority) return priority;
        }
        const x = score(a, metric), y = score(b, metric);
        if (x === null && y !== null) return 1;
        if (y === null && x !== null) return -1;
        return (y ?? 0) - (x ?? 0) || (b.views ?? 0) - (a.views ?? 0) || a.id.localeCompare(b.id);
    });
}

export function filterVideos(data, state) {
    const q = normalize(state.query);
    const exactElement = data.elements.find(e => [ e.symbol, e.name, e.english ].some(s => normalize(s) === q));
    const elementMatches = new Set(data.elements.filter(e => exactElement ? e === exactElement : [ e.name, e.symbol, e.english ].some(s => normalize(s).includes(q))).map(e => e.symbol));
    return data.videos.filter(v => (!state.channel || v.channelId === state.channel) && (!state.minViews || (v.views ?? -1) >= state.minViews) && (!q || (exactElement ? v.elements.includes(exactElement.symbol) : normalize(v.title).includes(q) || normalize(v.channel).includes(q) || v.elements.some(e => elementMatches.has(e)))));
}

export function groupVideos(elements, videos, query = "") {
    const groups = new Map(elements.map(e => [ e.symbol, [] ]));
    const q = normalize(query), exact = q && elements.find(e => [ e.symbol, e.name, e.english ].some(s => normalize(s) === q));
    for (const v of videos) for (const s of new Set(v.elements)) if (!exact || s === exact.symbol) groups.get(s)?.push(v);
    return groups;
}

export const plural = (n, one, few, many) => {
    const x = n % 100;
    return x >= 11 && x <= 14 ? many : n % 10 === 1 ? one : n % 10 >= 2 && n % 10 <= 4 ? few : many;
};

export function createPreviewPicker(random = Math.random) {
    const pools = new Map;
    return (key, videos) => {
        if (!videos.length) return null;
        const signature = videos.map(v => v.id).sort().join(",");
        let pool = pools.get(key);
        if (!pool || pool.signature !== signature) pool = {
            signature: signature,
            remaining: [],
            last: null
        };
        if (!pool.remaining.length) {
            pool.remaining = [ ...videos ];
            for (let i = pool.remaining.length - 1; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [pool.remaining[i], pool.remaining[j]] = [ pool.remaining[j], pool.remaining[i] ];
            }
            if (pool.remaining.length > 1 && pool.remaining.at(-1).id === pool.last) [pool.remaining[0], pool.remaining[pool.remaining.length - 1]] = [ pool.remaining.at(-1), pool.remaining[0] ];
        }
        const video = pool.remaining.pop();
        pool.last = video.id;
        pools.set(key, pool);
        return video;
    };
}