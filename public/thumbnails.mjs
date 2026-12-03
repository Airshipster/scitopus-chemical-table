export function findThumbnailMatte(pixels, width, height) {
    if (width < 16 || height < 16 || pixels.length !== width * height * 4) return null;
    const black = (x, y) => {
        const p = (y * width + x) * 4;
        return pixels[p + 3] >= 250 && Math.max(pixels[p], pixels[p + 1], pixels[p + 2]) <= 24;
    };
    const row = y => {
        let count = 0;
        for (let x = 0; x < width; x++) count += black(x, y);
        return count / width >= .95;
    };
    const col = x => {
        let count = 0;
        for (let y = 0; y < height; y++) count += black(x, y);
        return count / height >= .95;
    };
    const pair = (size, limit, edge) => {
        const max = Math.floor(size * limit);
        let first = 0, last = 0;
        while (first < max && edge(first)) first++;
        while (last < max && edge(size - 1 - last)) last++;
        if (first < 2 || last < 2 || Math.abs(first - last) > Math.max(2, (first + last) * .2) || edge(first) || edge(size - 1 - last)) return [ 0, 0 ];
        return [ first, last ];
    };
    const [top, bottom] = pair(height, .3, row), [left, right] = pair(width, .44, col);
    if (!top && !left) return null;
    return {
        left: left / width,
        top: top / height,
        width: (width - left - right) / width,
        height: (height - top - bottom) / height
    };
}