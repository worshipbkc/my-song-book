// --- ផ្នែក Share និង Export PDF/Image ---
let pendingSharePlaylistName = "";
let currentShareMode = "musician"; 
let isPlaylistPdfGenerationInProgress = false;
const PLAYLIST_PDF_IMAGE_QUALITY = 0.8;
let modernNotifViewportListenersAttached = false;
let modernNotifMessagesUnsubscribe = null;
let modernNotifMessageSending = false;
let editingModernMessageId = null;
let pendingModernSongMention = null;
let modernNotifComposerListenersAttached = false;
let modernNotifScrollLock = null;

function lockModernNotifBackgroundScroll() {
    if (modernNotifScrollLock) return;

    const body = document.body;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    modernNotifScrollLock = {
        scrollY,
        position: body.style.position,
        top: body.style.top,
        left: body.style.left,
        right: body.style.right,
        width: body.style.width,
        overflow: body.style.overflow
    };

    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';
    body.style.overflow = 'hidden';
}

function unlockModernNotifBackgroundScroll() {
    if (!modernNotifScrollLock) return;

    const body = document.body;
    const lockedScroll = modernNotifScrollLock;
    body.style.position = lockedScroll.position;
    body.style.top = lockedScroll.top;
    body.style.left = lockedScroll.left;
    body.style.right = lockedScroll.right;
    body.style.width = lockedScroll.width;
    body.style.overflow = lockedScroll.overflow;
    modernNotifScrollLock = null;
    window.scrollTo(0, lockedScroll.scrollY);
}

function portalModernNotifScreen(screen) {
    if (screen.parentElement !== document.body) {
        document.body.appendChild(screen);
    }
}

function syncModernNotifViewport() {
    const screen = document.getElementById('modernNotifScreen');
    if (!screen || screen.style.display === 'none') return;

    const viewport = window.visualViewport;
    const viewportHeight = viewport ? viewport.height : window.innerHeight;
    const viewportTop = viewport ? viewport.offsetTop : 0;
    const messageInput = document.getElementById('modAdminMsgInput');
    const mentionSearch = document.getElementById('modSongMentionSearch');
    const screenHeight = window.screen ? window.screen.height : window.innerHeight;
    const isComposerInputFocused = document.activeElement === messageInput ||
        document.activeElement === mentionSearch;
    const keyboardOpen = Boolean(isComposerInputFocused && viewportHeight < screenHeight * 0.78);

    if (keyboardOpen) {
        screen.style.setProperty('--modern-notif-viewport-height', `${viewportHeight}px`);
        screen.style.setProperty('--modern-notif-viewport-top', `${viewportTop}px`);
    } else {
        screen.style.removeProperty('--modern-notif-viewport-height');
        screen.style.removeProperty('--modern-notif-viewport-top');
    }
    screen.classList.toggle('keyboard-open', keyboardOpen);
}

function setupModernNotifViewport() {
    if (!modernNotifViewportListenersAttached) {
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', syncModernNotifViewport);
            window.visualViewport.addEventListener('scroll', syncModernNotifViewport);
        }
        window.addEventListener('resize', syncModernNotifViewport);

        const messageInput = document.getElementById('modAdminMsgInput');
        const mentionSearch = document.getElementById('modSongMentionSearch');
        [messageInput, mentionSearch].filter(Boolean).forEach(input => {
            input.addEventListener('focus', () => {
                syncModernNotifViewport();
                setTimeout(syncModernNotifViewport, 250);
                setTimeout(syncModernNotifViewport, 500);
            });
            input.addEventListener('blur', () => setTimeout(syncModernNotifViewport, 100));
        });
        if (messageInput) messageInput.addEventListener('input', updateModernNotifCharacterCount);

        modernNotifViewportListenersAttached = true;
    }

    setupModernNotifComposer();
    syncModernNotifViewport();
}

function handleShareCurrentPlaylist() {
    if ((currentFilterType === 'PLAYLIST' || currentFilterType === 'SETLIST') && currentFilterValue) {
        pendingSharePlaylistName = currentFilterValue;
        setShareMode('musician'); 
        openModal('sharePlaylistModal'); 
    }
}
function setShareMode(mode) {
    currentShareMode = mode;
    ['shareOptMusician', 'shareOptSinger', 'shareOptDark', 'shareOptTwoCol'].forEach(id => {
        const el = document.getElementById(id);
        if(el) el.classList.remove('active');
    });
    
    let btnId = 'shareOptMusician';
    if(mode === 'singer') btnId = 'shareOptSinger';
    if(mode === 'dark') btnId = 'shareOptDark';
    if(mode === 'twocol') btnId = 'shareOptTwoCol';
    
    const activeEl = document.getElementById(btnId);
    if(activeEl) activeEl.classList.add('active');
}
function executeShare(type) {
    closeModal('sharePlaylistModal');
    if (type === 'pdf') {
        sharePlaylistAsPDF(pendingSharePlaylistName);
    } else {
        sharePlaylistAsImages(pendingSharePlaylistName);
    }
}

function wrapLyricLine(line, ctx, lyricFont, chordFont, maxWidth, hideChords) {
    const rows = [];
    let row = [];
    let rowWidth = 0;
    let pendingChord = '';
    let pendingSpace = '';

    const addWord = (word) => {
        let text = (row.length ? pendingSpace : '') + word;
        pendingSpace = '';

        ctx.font = lyricFont;
        let textWidth = ctx.measureText(text).width;
        ctx.font = chordFont;
        let chordWidth = hideChords || !pendingChord ? 0 : ctx.measureText(pendingChord).width;
        let segmentWidth = Math.max(textWidth, chordWidth);

        if (row.length && rowWidth + segmentWidth > maxWidth) {
            rows.push(row);
            row = [];
            rowWidth = 0;
            text = word;
            ctx.font = lyricFont;
            textWidth = ctx.measureText(text).width;
            ctx.font = chordFont;
            chordWidth = hideChords || !pendingChord ? 0 : ctx.measureText(pendingChord).width;
            segmentWidth = Math.max(textWidth, chordWidth);
        }

        row.push({ text, chord: hideChords ? '' : pendingChord });
        rowWidth += segmentWidth;
        pendingChord = '';
    };

    const parts = line.split(/(\[.*?\])/g);
    for (const part of parts) {
        if (/^\[.*\]$/.test(part)) {
            if (!hideChords) pendingChord = part.slice(1, -1);
            continue;
        }

        const words = part.match(/\s+|[^\s]+/g) || [];
        for (const word of words) {
            if (/^\s+$/.test(word)) {
                pendingSpace += word;
            } else {
                addWord(word);
            }
        }
    }

    if (row.length) rows.push(row);
    return rows;
}

async function generateLyricsImages(song, mode, playlistName, options = {}) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');

    const isDark = mode === 'dark';
    const isTwoCol = mode === 'twocol';
    const hideChords = mode === 'singer';
    const bgColor = isDark ? '#0f172a' : '#ffffff';
    const titleColor = isDark ? '#3b82f6' : '#2563eb';
    const textColor = isDark ? '#f8fafc' : '#0f172a';
    const metaColor = isDark ? '#94a3b8' : '#64748b';
    const chordColor = isDark ? '#f87171' : '#ef4444';
    const width = isTwoCol ? 1527 : 1080;
    const pageHeight = isTwoCol ? 1080 : 1527;
    const lines = (song.lyrics || '').split('\n');
    while (lines.length > 1 && lines[lines.length - 1].trim() === '') lines.pop();
    const songTitle = song.title || 'គ្មានចំណងជើង';
    const printKey = (song.songKey || 'C').split(/[\s,/-]+/)[0].trim();
    const songMeta = `🎤 ${song.artist || 'មិនស្គាល់'}   |   🎼 Key: ${printKey}`;

    ctx.font = 'bold 36px "Kantumruy Pro", sans-serif';
    let maxHeaderWidth = ctx.measureText(songTitle).width;
    ctx.font = '24px "Kantumruy Pro", sans-serif';
    maxHeaderWidth = Math.max(maxHeaderWidth, ctx.measureText(songMeta).width);
    if (playlistName) {
        ctx.font = 'bold 18px "Kantumruy Pro", sans-serif';
        const headerText = options.forPdf
            ? '🎶 ក្រុមជំនុំរស្មីវិជ្ជាថ្មី     ចម្រៀងសរសើរដំកើងព្រះ'
            : `📅 Playlist: ${playlistName}  |  App ចម្រៀងសរសើរដំកើងព្រះ`;
        maxHeaderWidth = Math.max(maxHeaderWidth, ctx.measureText(headerText).width);
    }

    const bodyWidth = isTwoCol ? width / 2 - 100 : width - 120;
    const targetLinesPerColumn = isTwoCol ? 11 : 16;
    const verticalScale = (pageHeight - 190) / (220 + targetLinesPerColumn * 55);
    const headerWidthScale = (width - 120) / Math.max(maxHeaderWidth, 1);
    const fontScale = Math.min(1.25, verticalScale, headerWidthScale);
    const lyricFont = `${26 * fontScale}px "Kantumruy Pro", sans-serif`;
    const chordFont = `bold ${24 * fontScale}px Arial, sans-serif`;
    const lineHeight = 55 * fontScale;
    const blankLineHeight = 25 * fontScale;
    const startY = 220 * fontScale;
    const bottomY = pageHeight - 100;
    const pageLayouts = [[]];
    let pageIndex = 0;
    let columnIndex = 0;
    let currentY = startY;

    const advanceColumnOrPage = () => {
        if (isTwoCol && columnIndex === 0) {
            columnIndex = 1;
        } else {
            pageLayouts.push([]);
            pageIndex++;
            columnIndex = 0;
        }
        currentY = startY;
    };

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
        const line = lines[lineIndex];
        if (options.forPdf && lineIndex > 0 && lineIndex % 100 === 0) {
            await yieldToBrowser();
        }

        if (line.trim() === '') {
            if (currentY + blankLineHeight > bottomY) advanceColumnOrPage();
            pageLayouts[pageIndex].push({ segments: [], y: currentY, columnIndex, isBlank: true });
            currentY += blankLineHeight;
            continue;
        }

        const isHeader = /^(Intro|I\.|II\.|III\.|IV\.|V\.|Pre|R1\.|R2\.|Chorus|Bridge|Instr\.)/i.test(line.trim());
        const lineFont = isHeader
            ? `bold ${28 * fontScale}px "Kantumruy Pro", sans-serif`
            : lyricFont;
        const rows = wrapLyricLine(line, ctx, lineFont, chordFont, bodyWidth, hideChords);

        rows.forEach(segments => {
            if (currentY + lineHeight > bottomY) advanceColumnOrPage();

            pageLayouts[pageIndex].push({ segments, y: currentY, columnIndex, isHeader });
            currentY += lineHeight;
        });
    }

    if (options.countOnly) return pageLayouts.length;

    const pageImages = [];
    for (let currentPage = 0; currentPage < pageLayouts.length; currentPage++) {
        canvas.width = width;
        canvas.height = pageHeight;
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, width, pageHeight);

        if (playlistName) {
            drawPlaylistShareHeader(ctx, width, 40 * fontScale, mode, playlistName, options.forPdf);
        }

        ctx.fillStyle = titleColor;
        ctx.font = `bold ${36 * fontScale}px "Kantumruy Pro", sans-serif`;
        ctx.fillText(songTitle, 60, 100 * fontScale);

        ctx.fillStyle = metaColor;
        ctx.font = `${24 * fontScale}px "Kantumruy Pro", sans-serif`;
        ctx.fillText(songMeta, 60, 140 * fontScale);

        ctx.strokeStyle = isDark ? '#334155' : '#d4d8e5';
        ctx.lineWidth = 2 * fontScale;
        ctx.beginPath();
        ctx.moveTo(60, 160 * fontScale);
        ctx.lineTo(width - 60, 160 * fontScale);
        ctx.stroke();

        const col1X = 60;
        const col2X = width / 2 + 40;
        pageLayouts[currentPage].forEach(({ segments, y, columnIndex: lineColumn, isHeader }) => {
            if (!segments.length) return;
            const startX = isTwoCol && lineColumn === 1 ? col2X : col1X;
            let currentX = startX;
            const lineFont = isHeader
                ? `bold ${28 * fontScale}px "Kantumruy Pro", sans-serif`
                : lyricFont;

            segments.forEach(({ text, chord }) => {
                if (chord && !hideChords) {
                    const currentStep = (typeof currentTransposeStep !== 'undefined') ? currentTransposeStep : 0;
                    ctx.fillStyle = chordColor;
                    ctx.font = chordFont;
                    ctx.fillText(transposeSingleChord(chord, currentStep), currentX, y - 30 * fontScale);
                }

                ctx.fillStyle = isHeader ? titleColor : textColor;
                ctx.font = lineFont;
                const availableWidth = Math.max(0, bodyWidth - (currentX - startX));
                ctx.fillText(text, currentX, y, availableWidth || undefined);
                currentX += ctx.measureText(text).width;
            });
        });

        if (pageLayouts.length > 1 && options.showLocalPageNumbers !== false) {
            ctx.fillStyle = metaColor;
            ctx.font = `${16 * fontScale}px "Kantumruy Pro", sans-serif`;
            ctx.textAlign = 'right';
            ctx.fillText(`ទំព័រ ${currentPage + 1} / ${pageLayouts.length}`, width - 60, pageHeight - 35);
            ctx.textAlign = 'left';
        }

        pageImages.push(canvas.toDataURL('image/jpeg', 0.9));
        if (options.forPdf && currentPage < pageLayouts.length - 1) {
            await yieldToBrowser();
        }
    }

    return pageImages;
}

function processExistingImage(imageUrl, mode, playlistName, songData, options = {}) {
    return new Promise((resolve, reject) => {
        const safeUrl = safeImageUrl(imageUrl);
        if (!safeUrl) {
            resolve('');
            return;
        }
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            try {
                const pdfPageSize = options.forPdf
                    ? getPlaylistPdfImagePageSize(
                        getPlaylistPdfPageSize(mode),
                        img.width,
                        img.height
                    )
                    : null;
                const imageScale = pdfPageSize
                    ? Math.min(1, pdfPageSize.width / img.width, pdfPageSize.height / img.height)
                    : 1;
                const drawWidth = Math.max(1, Math.round(img.width * imageScale));
                const drawHeight = Math.max(1, Math.round(img.height * imageScale));
                const topOffset = playlistName ? 50 * imageScale : 0;
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                const isDark = mode === 'dark';
                const bgColor = isDark ? '#0f172a' : '#ffffff';

                canvas.width = drawWidth;
                canvas.height = Math.max(1, Math.ceil(drawHeight + topOffset));

                ctx.fillStyle = bgColor;
                ctx.fillRect(0, 0, canvas.width, canvas.height);

                if (isDark) {
                    ctx.filter = 'invert(1) hue-rotate(180deg)';
                    ctx.drawImage(img, 0, topOffset, drawWidth, drawHeight);
                    ctx.filter = 'none';
                } else {
                    ctx.drawImage(img, 0, topOffset, drawWidth, drawHeight);
                }

                if (playlistName) {
                    drawPlaylistShareHeader(
                        ctx,
                        canvas.width,
                        50 * imageScale,
                        mode,
                        playlistName,
                        options.forPdf
                    );
                }

                resolve(canvas.toDataURL('image/jpeg', 0.9));
            } catch (error) {
                reject(error);
            }
        };
        img.onerror = () => reject(new Error('Could not load a playlist page image'));
        
        if (safeUrl.startsWith('data:image')) img.src = safeUrl;
        else img.src = safeUrl + (safeUrl.includes('?') ? '&' : '?') + 't=' + new Date().getTime(); 
    });
}

async function getSongImages(song, playlistName, options = {}) {
    const hasLyrics = typeof song.lyrics === 'string' && song.lyrics.trim().length > 0;
    const imageUrl = safeImageUrl(song.imageUrl);
    const mode = options.mode || currentShareMode;
    const shouldReflowLyrics = options.forPdf && shouldReflowPdfLyrics(song, imageUrl, mode);

    if (hasLyrics && (!imageUrl || shouldReflowLyrics)) {
        return generateLyricsImages(song, mode, playlistName, {
            showLocalPageNumbers: !options.forPdf,
            forPdf: options.forPdf
        });
    }
    if (imageUrl) {
        const image = await processExistingImage(imageUrl, mode, playlistName, song, options);
        return image ? [image] : [];
    }
    return [];
}

function shouldReflowPdfLyrics(song, imageUrl, mode = currentShareMode) {
    return Boolean(
        imageUrl &&
        typeof song.lyrics === 'string' &&
        song.lyrics.trim() &&
        (mode === 'singer' || mode === 'twocol')
    );
}

async function getSongPdfPageCount(song, playlistName, mode = currentShareMode) {
    const hasLyrics = typeof song.lyrics === 'string' && song.lyrics.trim().length > 0;
    const imageUrl = safeImageUrl(song.imageUrl);
    if (hasLyrics && (!imageUrl || shouldReflowPdfLyrics(song, imageUrl, mode))) {
        return generateLyricsImages(song, mode, playlistName, {
            forPdf: true,
            countOnly: true
        });
    }
    return imageUrl ? 1 : 0;
}

function yieldToBrowser() {
    return new Promise(resolve => window.setTimeout(resolve, 0));
}

async function createImageFiles(imagePages, baseName) {
    return Promise.all(imagePages.map(async (imageData, index) => {
        const response = await fetch(imageData);
        if (!response.ok) throw new Error(`Unable to retrieve image: ${response.status}`);
        const blob = await response.blob();
        const suffix = imagePages.length > 1 ? `_${index + 1}-of-${imagePages.length}` : '';
        return new File([blob], `${baseName}${suffix}.jpg`, { type: blob.type || 'image/jpeg' });
    }));
}

function downloadImageFiles(files) {
    files.forEach(file => {
        const url = URL.createObjectURL(file);
        const link = document.createElement('a');
        link.href = url;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
}

async function downloadSongAction(songId) {
    const song = songsList.find(s => s.id === songId); if (!song) return;
    try {
        showToast('កំពុងរៀបចំទាញយក...', 'info');
        const imagePages = await getSongImages(song, null);
        if (imagePages.length === 0) { showToast('គ្មានទិន្នន័យសម្រាប់ទាញយកទេ', 'warning'); return; }

        const safeTitle = (song.title || 'Song').replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, '_');
        const files = await createImageFiles(imagePages, safeTitle);
        downloadImageFiles(files);
        showToast(files.length > 1 ? `បានទាញយក ${files.length} សន្លឹក` : 'ទាញយករួចរាល់', 'success');
    } catch (e) { console.error(e); showToast('បរាជ័យក្នុងការទាញយក', 'error'); }
}

async function shareSongImage(songId) {
    const song = songsList.find(s => s.id === songId); if (!song) return;
    const shareTitle = song.title || 'ចម្រៀងសរសើរដំកើង'; 
    const shareText = `🎵 ${song.title || ''}`;
    try {
        showToast('កំពុងរៀបចំទិន្នន័យ...', 'info');
        const imagePages = await getSongImages(song, null);
        if (imagePages.length === 0) { showToast('មិនមានរូបភាពទេ', 'warning'); return; }

        const safeTitle = shareTitle.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, '_');
        const files = await createImageFiles(imagePages, safeTitle);
        if (navigator.canShare && navigator.canShare({ files })) {
            await navigator.share({ title: shareTitle, text: shareText, files });
        } else {
            downloadImageFiles(files);
            showToast('បាន Save ចូលទូរស័ព្ទជំនួសការ Share', 'info');
        }
    } catch (err) { console.error(err); showToast('មានបញ្ហាក្នុងការ Share', 'error'); }
}

function getPlaylistPdfPageSize(mode) {
    return mode === 'twocol'
        ? { width: 1527, height: 1080, orientation: 'landscape' }
        : { width: 1080, height: 1527, orientation: 'portrait' };
}

function getPlaylistPdfPageSizeMm(pageSize) {
    return pageSize.orientation === 'landscape'
        ? { width: 297, height: 210 }
        : { width: 210, height: 297 };
}

function getPlaylistPdfImagePageSize(pageSize, imageWidth, imageHeight) {
    return pageSize.orientation === 'landscape' || imageWidth > imageHeight
        ? getPlaylistPdfPageSize('twocol')
        : pageSize;
}

function getPlaylistPdfColors(mode) {
    const isDark = mode === 'dark';
    return {
        background: isDark ? '#0f172a' : '#ffffff',
        surface: isDark ? '#1e293b' : '#f1f5f9',
        text: isDark ? '#f8fafc' : '#0f172a',
        muted: isDark ? '#94a3b8' : '#64748b',
        primary: isDark ? '#60a5fa' : '#2563eb',
        divider: isDark ? '#334155' : '#dbe3ef'
    };
}

function drawPlaylistShareHeader(ctx, width, height, mode, playlistName, forPdf = false) {
    if (!playlistName) return;

    const colors = getPlaylistPdfColors(mode);
    const headerText = `📅 Playlist: ${playlistName}  |  App ចម្រៀងសរសើរដំកើងព្រះ`;
    const padding = forPdf ? Math.max(12, width * 0.05) : Math.max(12, height * 0.3);
    const baseline = height * 0.68;

    if (forPdf) {
        const churchName = '🎶 ក្រុមជំនុំរស្មីវិជ្ជាថ្មី';
        const appTitle = 'ចម្រៀងសរសើរដំកើងព្រះ';
        const gap = Math.max(12, height * 0.36);
        const maxTextWidth = Math.max(1, width - padding * 2 - gap);
        const baseFontSize = height * 0.45;
        ctx.font = `bold ${baseFontSize}px "Kantumruy Pro", sans-serif`;
        const measuredTextWidth = ctx.measureText(churchName).width + ctx.measureText(appTitle).width;
        const fontScale = Math.min(1, maxTextWidth / Math.max(measuredTextWidth, 1));
        ctx.font = `bold ${baseFontSize * fontScale}px "Kantumruy Pro", sans-serif`;

        const churchWidth = ctx.measureText(churchName).width;
        const appWidth = ctx.measureText(appTitle).width;

        ctx.fillStyle = colors.surface;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'left';
        ctx.fillText(churchName, padding, baseline, churchWidth);
        ctx.textAlign = 'right';
        ctx.fillText(appTitle, width - padding, baseline, appWidth);
    } else {
        ctx.fillStyle = colors.surface;
        ctx.fillRect(0, 0, width, height);
        ctx.fillStyle = colors.muted;
        ctx.font = `bold ${height * 0.45}px "Kantumruy Pro", sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(headerText, width / 2, baseline, width - 24);
    }
    ctx.textAlign = 'left';
}

function wrapCanvasText(ctx, text, maxWidth) {
    const words = String(text || '').trim().split(/\s+/);
    const lines = [];
    let line = '';

    words.forEach(word => {
        const candidate = line ? `${line} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            line = candidate;
            return;
        }

        if (line) {
            lines.push(line);
            line = '';
        }

        if (ctx.measureText(word).width <= maxWidth) {
            line = word;
            return;
        }

        const graphemes = word.match(/\P{M}\p{M}*/gu) || Array.from(word);
        graphemes.forEach(grapheme => {
            const nextLine = line + grapheme;
            if (line && ctx.measureText(nextLine).width > maxWidth) {
                lines.push(line);
                line = grapheme;
            } else {
                line = nextLine;
            }
        });
        if (ctx.measureText(line).width > maxWidth) {
            lines.push(line);
            line = '';
        }
    });

    if (line) lines.push(line);
    return lines;
}

function splitPlaylistTitleByScript(text) {
    const khmerParts = [];
    const otherParts = [];

    String(text || '').trim().split(/\s+/).forEach(word => {
        let part = '';
        let partIsKhmer = null;
        const graphemes = word.match(/\P{M}\p{M}*/gu) || Array.from(word);

        graphemes.forEach(grapheme => {
            const isKhmer = /[\u1780-\u17FF]/.test(grapheme);
            if (part && isKhmer !== partIsKhmer) {
                (partIsKhmer ? khmerParts : otherParts).push(part);
                part = '';
            }
            part += grapheme;
            partIsKhmer = isKhmer;
        });

        if (part) (partIsKhmer ? khmerParts : otherParts).push(part);
    });

    return [khmerParts.join(' '), otherParts.join(' ')].filter(Boolean);
}

function drawPlaylistPdfFooter(ctx, pageSize, colors, pageNumber, totalPages, playlistName) {
    const { width, height } = pageSize;
    const footerY = height - 82;

    ctx.fillStyle = colors.surface;
    ctx.fillRect(0, footerY, width, 82);
    ctx.strokeStyle = colors.divider;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(48, footerY);
    ctx.lineTo(width - 48, footerY);
    ctx.stroke();

    ctx.fillStyle = colors.muted;
    ctx.font = '18px "Kantumruy Pro", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(playlistName, 48, height - 32, Math.max(100, width - 300));
    ctx.textAlign = 'right';
    ctx.fillText(`ទំព័រ ${pageNumber} / ${totalPages}`, width - 48, height - 32);
    ctx.textAlign = 'left';
}

function createPlaylistPdfCoverPage(playlistName, songCount, mode, pageSize, totalPages) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const { width, height } = pageSize;
    const colors = getPlaylistPdfColors(mode);
    canvas.width = width;
    canvas.height = height;

    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);

    const accent = ctx.createLinearGradient(0, 0, width, 0);
    accent.addColorStop(0, colors.primary);
    accent.addColorStop(1, mode === 'dark' ? '#818cf8' : '#7c3aed');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, width, 18);

    const artX = width * 0.82;
    const artY = height * 0.27;
    const artRadius = Math.min(width, height) * 0.18;
    const artGradient = ctx.createLinearGradient(
        artX - artRadius,
        artY - artRadius,
        artX + artRadius,
        artY + artRadius
    );
    artGradient.addColorStop(0, mode === 'dark' ? '#1e3a8a' : '#eff6ff');
    artGradient.addColorStop(1, colors.surface);
    ctx.save();
    ctx.beginPath();
    ctx.arc(artX, artY, artRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = artGradient;
    ctx.fillRect(artX - artRadius, artY - artRadius, artRadius * 2, artRadius * 2);

    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = colors.primary;
    ctx.lineWidth = 3;
    [0.58, 0.78].forEach(scale => {
        ctx.beginPath();
        ctx.arc(artX, artY, artRadius * scale, 0, Math.PI * 2);
        ctx.stroke();
    });
    ctx.globalAlpha = 1;

    const leftNoteX = artX - artRadius * 0.23;
    const rightNoteX = artX + artRadius * 0.18;
    const leftNoteY = artY + artRadius * 0.26;
    const rightNoteY = artY + artRadius * 0.2;
    const leftStemX = leftNoteX + artRadius * 0.1;
    const rightStemX = rightNoteX + artRadius * 0.1;
    const leftStemY = artY - artRadius * 0.38;
    const rightStemY = artY - artRadius * 0.45;

    ctx.fillStyle = colors.primary;
    ctx.beginPath();
    ctx.ellipse(leftNoteX, leftNoteY, artRadius * 0.13, artRadius * 0.085, -0.3, 0, Math.PI * 2);
    ctx.ellipse(rightNoteX, rightNoteY, artRadius * 0.13, artRadius * 0.085, -0.3, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = colors.primary;
    ctx.lineWidth = Math.max(8, artRadius * 0.075);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftStemX, leftNoteY);
    ctx.lineTo(leftStemX, leftStemY);
    ctx.moveTo(rightStemX, rightNoteY);
    ctx.lineTo(rightStemX, rightStemY);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(leftStemX, leftStemY);
    ctx.lineTo(rightStemX, rightStemY);
    ctx.lineTo(rightStemX, rightStemY + artRadius * 0.13);
    ctx.lineTo(leftStemX, leftStemY + artRadius * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.fillStyle = colors.primary;
    ctx.font = 'bold 36px "Kantumruy Pro", sans-serif';
    ctx.fillText('🎶 ក្រុមជំនុំរស្មីវិជ្ជាថ្មី 🎶', width / 2, height * 0.25, width - 120);

    ctx.fillStyle = colors.muted;
    ctx.font = '24px "Kantumruy Pro", sans-serif';
    ctx.fillText('បញ្ជីចម្រៀងថ្វាយបង្គំ', width / 2, height * 0.34, width - 120);

    ctx.fillStyle = colors.text;
    let titleFontSize = 62;
    let titleLines;
    const titleParts = splitPlaylistTitleByScript(playlistName);
    do {
        ctx.font = `bold ${titleFontSize}px "Kantumruy Pro", sans-serif`;
        titleLines = titleParts.flatMap(part => wrapCanvasText(ctx, part, width - 180));
        if (titleLines.length <= 3 || titleFontSize <= 34) break;
        titleFontSize = Math.max(34, titleFontSize - 6);
    } while (true);

    const titleLineHeight = titleFontSize * 1.32;
    const titleStartY = height * 0.5 - ((titleLines.length - 1) * titleLineHeight) / 2;
    ctx.textAlign = 'center';
    titleLines.forEach((line, index) => {
        ctx.fillText(line, width / 2, titleStartY + index * titleLineHeight, width - 180);
    });

    ctx.fillStyle = colors.primary;
    ctx.fillRect(width * 0.38, height * 0.63, width * 0.24, 4);

    ctx.fillStyle = colors.muted;
    ctx.font = 'bold 28px "Kantumruy Pro", sans-serif';
    ctx.fillText(`${songCount} បទចម្រៀង`, width / 2, height * 0.7);
    ctx.font = '22px "Kantumruy Pro", sans-serif';
    ctx.fillText('រៀបចំសម្រាប់ការថ្វាយបង្គំ', width / 2, height * 0.75);
    ctx.fillStyle = colors.text;
    ctx.font = 'bold 22px "Kantumruy Pro", sans-serif';
    ctx.fillText('រួមគ្នាសរសើរ និងថ្វាយបង្គំដោយអំណរ', width / 2, height * 0.83, width - 120);
    ctx.fillStyle = colors.primary;
    ctx.font = '20px "Kantumruy Pro", sans-serif';
    ctx.fillText('ទំនុកតម្កើង 100:2', width / 2, height * 0.87);
    ctx.textAlign = 'left';

    drawPlaylistPdfFooter(ctx, pageSize, colors, 1, totalPages, playlistName);
    return canvas.toDataURL('image/jpeg', 0.92);
}

function createPlaylistPdfContentsPage(playlistName, entries, pageIndex, pageCount, pageSize, mode, pageNumber, totalPages) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const { width, height } = pageSize;
    const colors = getPlaylistPdfColors(mode);
    const rowHeight = 72;
    const firstRowY = 220;
    const entriesPerPage = Math.max(1, Math.floor((height - 310) / rowHeight));
    const pageEntries = entries.slice(pageIndex * entriesPerPage, (pageIndex + 1) * entriesPerPage);

    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = colors.primary;
    ctx.font = 'bold 42px "Kantumruy Pro", sans-serif';
    ctx.fillText('មាតិកាបទចម្រៀង', 56, 92, width - 112);

    ctx.strokeStyle = colors.divider;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(56, 130);
    ctx.lineTo(width - 56, 130);
    ctx.stroke();

    pageEntries.forEach((entry, index) => {
        const rowY = firstRowY + index * rowHeight;
        const itemNumber = pageIndex * entriesPerPage + index + 1;
        const titleX = 124;
        const titleMaxWidth = width - 330;

        ctx.fillStyle = colors.surface;
        ctx.beginPath();
        ctx.arc(78, rowY - 6, 22, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = colors.primary;
        ctx.font = 'bold 20px "Kantumruy Pro", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(String(itemNumber), 78, rowY + 1);

        ctx.textAlign = 'left';
        ctx.fillStyle = colors.text;
        ctx.font = 'bold 24px "Kantumruy Pro", sans-serif';
        ctx.fillText(entry.song.title || 'គ្មានចំណងជើង', titleX, rowY - 8, titleMaxWidth);

        ctx.fillStyle = colors.muted;
        ctx.font = '18px "Kantumruy Pro", sans-serif';
        ctx.fillText(entry.song.artist || 'មិនស្គាល់សិល្បករ', titleX, rowY + 20, titleMaxWidth);

        ctx.fillStyle = colors.primary;
        ctx.font = 'bold 18px "Kantumruy Pro", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`ទំព័រ ${entry.pageNumber}`, width - 56, rowY + 2);

        if (index < pageEntries.length - 1) {
            ctx.strokeStyle = colors.divider;
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(titleX, rowY + 36);
            ctx.lineTo(width - 56, rowY + 36);
            ctx.stroke();
        }
    });

    ctx.textAlign = 'left';
    if (pageCount > 1) {
        ctx.fillStyle = colors.muted;
        ctx.font = '18px "Kantumruy Pro", sans-serif';
        ctx.fillText(`បញ្ជី ${pageIndex + 1} / ${pageCount}`, 56, height - 104);
    }

    drawPlaylistPdfFooter(ctx, pageSize, colors, pageNumber, totalPages, playlistName);
    return canvas.toDataURL('image/jpeg', 0.92);
}

function loadImageForPdf(source) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        if (!source.startsWith('data:image/')) image.crossOrigin = 'Anonymous';
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Could not load a playlist page image'));
        image.src = source;
    });
}

async function normalizePlaylistPdfPage(source, pageSize, mode, playlistName, pageNumber, totalPages) {
    const image = await loadImageForPdf(source);
    const outputPageSize = getPlaylistPdfImagePageSize(pageSize, image.width, image.height);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const colors = getPlaylistPdfColors(mode);
    const { width, height } = outputPageSize;
    const contentHeight = height - 90;
    const scale = Math.min((width - 64) / image.width, contentHeight / image.height);
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;

    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = colors.background;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, (width - drawWidth) / 2, 0, drawWidth, drawHeight);
    drawPlaylistPdfFooter(ctx, outputPageSize, colors, pageNumber, totalPages, playlistName);
    return {
        imageData: canvas.toDataURL('image/jpeg', PLAYLIST_PDF_IMAGE_QUALITY),
        pageSize: outputPageSize
    };
}

async function sharePlaylistAsPDF(playlistName) {
    const songIds = currentFilterType === 'SETLIST' ? globalSetlists[playlistName] : playlists[playlistName];
    if (!songIds || songIds.length === 0) return;
    if (isPlaylistPdfGenerationInProgress) {
        showToast('កំពុងបង្កើត PDF សូមរង់ចាំ...', 'info');
        return;
    }

    isPlaylistPdfGenerationInProgress = true;
    showToast('កំពុងបង្កើត PDF សូមរង់ចាំបន្តិច...', 'info');

    try {
        if (!window.jspdf || !window.jspdf.jsPDF) {
            throw new Error('jsPDF is unavailable');
        }

        if (document.fonts && document.fonts.ready) await document.fonts.ready;

        const { jsPDF } = window.jspdf;
        const shareMode = currentShareMode;
        const pageSize = getPlaylistPdfPageSize(shareMode);
        const entries = [];
        const songsById = new Map(songsList.map(song => [song.id, song]));
        let unchangedImageCount = 0;

        for (let i = 0; i < songIds.length; i++) {
            const song = songsById.get(songIds[i]);
            if (!song) continue;

            const hasLyrics = typeof song.lyrics === 'string' && song.lyrics.trim().length > 0;
            if ((shareMode === 'singer' || shareMode === 'twocol') &&
                song.imageUrl && !hasLyrics) {
                unchangedImageCount++;
            }

            const pageCount = await getSongPdfPageCount(song, playlistName, shareMode);
            if (pageCount) entries.push({ song, pageCount });
            if ((i + 1) % 4 === 0) await yieldToBrowser();
        }

        if (!entries.length) {
            showToast('មិនមានទិន្នន័យសម្រាប់បង្កើត PDF ទេ', 'warning');
            return;
        }

        const entriesPerPage = Math.max(1, Math.floor((pageSize.height - 310) / 72));
        const contentsPageCount = Math.ceil(entries.length / entriesPerPage);
        const lyricPageCount = entries.reduce((total, entry) => total + entry.pageCount, 0);
        const totalPages = 1 + contentsPageCount + lyricPageCount;
        const contentsEntries = [];
        let nextPageNumber = 2 + contentsPageCount;

        entries.forEach(entry => {
            contentsEntries.push({
                song: entry.song,
                pageNumber: nextPageNumber
            });
            nextPageNumber += entry.pageCount;
        });

        const doc = new jsPDF({
            orientation: pageSize.orientation,
            unit: 'mm',
            format: 'a4',
            compress: true
        });
        doc.setDisplayMode('fullpage', 'single');
        doc.setProperties({
            title: playlistName,
            subject: 'Worship playlist',
            author: 'ចម្រៀងសរសើរដំកើងព្រះ'
        });

        const cover = createPlaylistPdfCoverPage(
            playlistName,
            entries.length,
            shareMode,
            pageSize,
            totalPages
        );
        const pageDimensions = getPlaylistPdfPageSizeMm(pageSize);
        doc.addImage(cover, 'JPEG', 0, 0, pageDimensions.width, pageDimensions.height, undefined, 'FAST');

        for (let pageIndex = 0; pageIndex < contentsPageCount; pageIndex++) {
            const pageNumber = 2 + pageIndex;
            const contentsPage = createPlaylistPdfContentsPage(
                playlistName,
                contentsEntries,
                pageIndex,
                contentsPageCount,
                pageSize,
                shareMode,
                pageNumber,
                totalPages
            );
            doc.addPage('a4', pageSize.orientation);
            doc.addImage(contentsPage, 'JPEG', 0, 0, pageDimensions.width, pageDimensions.height, undefined, 'FAST');
        }

        let pageNumber = 2 + contentsPageCount;
        for (const entry of entries) {
            const pages = await getSongImages(entry.song, playlistName, {
                forPdf: true,
                mode: shareMode
            });
            if (pages.length !== entry.pageCount) {
                throw new Error(`PDF page count changed for song: ${entry.song.title || entry.song.id}`);
            }

            for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
                const normalizedPage = await normalizePlaylistPdfPage(
                    pages[pageIndex],
                    pageSize,
                    shareMode,
                    playlistName,
                    pageNumber,
                    totalPages
                );
                const dimensions = getPlaylistPdfPageSizeMm(normalizedPage.pageSize);
                doc.addPage('a4', normalizedPage.pageSize.orientation);
                doc.addImage(
                    normalizedPage.imageData,
                    'JPEG',
                    0,
                    0,
                    dimensions.width,
                    dimensions.height,
                    undefined,
                    'FAST'
                );
                normalizedPage.imageData = '';
                pageNumber++;
                pages[pageIndex] = '';
                if ((pageIndex + 1) % 3 === 0) await yieldToBrowser();
            }
            pages.length = 0;
            await yieldToBrowser();
        }

        const pdfBlob = doc.output('blob');
        const safeName = playlistName.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_") || 'playlist';
        const pdfFile = new File([pdfBlob], `${safeName}.pdf`, { type: 'application/pdf' });
        const notice = unchangedImageCount
            ? ` ${unchangedImageCount} បទប្រើរូបដើម ព្រោះគ្មានអត្ថបទសម្រាប់ប្តូរទម្រង់។`
            : '';
        const canShareFile = navigator.canShare && navigator.canShare({ files: [pdfFile] });
        const shareData = {
            title: `Playlist: ${playlistName}`,
            text: `ចម្រៀងសម្រាប់: ${playlistName}`,
            files: [pdfFile]
        };
        const downloadPdf = () => {
            const url = URL.createObjectURL(pdfBlob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${safeName}.pdf`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast(`បានទាញយកជា PDF។${notice}`, unchangedImageCount ? 'warning' : 'success');
        };
        const sharePdf = async () => {
            try {
                await navigator.share(shareData);
                showToast(
                    unchangedImageCount ? `បាន Share រួច។${notice}` : 'បាន Share Playlist ជា PDF រួចរាល់',
                    unchangedImageCount ? 'warning' : 'success'
                );
            } catch (error) {
                if (error && error.name === 'AbortError') return;
                console.error('Unable to share playlist PDF:', error);
                downloadPdf();
            }
        };

        if (canShareFile) {
            if (navigator.userActivation && navigator.userActivation.isActive) {
                await sharePdf();
            } else if (typeof showCustomConfirm === 'function') {
                showCustomConfirm(
                    'PDF រួចរាល់',
                    'ចុចយល់ព្រម ដើម្បីបើកកម្មវិធីចែករំលែក PDF',
                    () => { void sharePdf(); }
                );
            } else {
                downloadPdf();
            }
        } else {
            downloadPdf();
        }
    } catch (err) {
        console.error('Unable to create or share playlist PDF:', err);
        const errorDetail = err instanceof Error ? err.message : String(err);
        showToast(
            `មានបញ្ហាក្នុងការបង្កើត PDF${errorDetail ? `: ${errorDetail.slice(0, 100)}` : ''}`,
            'error'
        );
    } finally {
        isPlaylistPdfGenerationInProgress = false;
    }
}

async function sharePlaylistAsImages(playlistName) {
    let songIds = currentFilterType === 'SETLIST' ? globalSetlists[playlistName] : playlists[playlistName];
    if (!songIds || songIds.length === 0) return;

    showToast('កំពុងរៀបចំរូបភាព...', 'info');
    
    let filesToShare = [];
    for (let i = 0; i < songIds.length; i++) {
        const song = songsList.find(s => s.id === songIds[i]);
        if (!song) continue;

        try {
            const safeTitle = song.title ? song.title.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, '_') : 'Song';
            const imagePages = await getSongImages(song, playlistName);
            const songFiles = await createImageFiles(imagePages, `${i + 1}_${safeTitle}`);
            filesToShare.push(...songFiles);
        } catch (err) {
            console.error(`Unable to prepare playlist images for ${song.title || 'song'}`, err);
        }
    }

    if (filesToShare.length > 0) {
        if (navigator.canShare && navigator.canShare({ files: filesToShare })) {
            try {
                await navigator.share({
                    title: `Playlist: ${playlistName}`,
                    text: `សូមជូនបទចម្រៀងពី Playlist: ${playlistName}`,
                    files: filesToShare
                });
            } catch (err) {
                console.error('Unable to share playlist images', err);
            }
        } else {
            showToast('Browser របស់អ្នកមិនគាំទ្រការ Share ទេ', 'warning');
        }
    }
}


// --- ផ្នែក ការជូនដំណឹង (Notifications) គ្រប់ទម្រង់ ---
function openNotificationModal() {
    openModal('notificationModal');
    switchNotifTab('news'); 
    loadAdminMessages();    
    renderNewSongsTab();    
}

function switchNotifTab(tab) {
    const btnNews = document.getElementById('btnTabNews');
    const btnSongs = document.getElementById('btnTabSongs');
    const contentNews = document.getElementById('contentTabNews');
    const contentSongs = document.getElementById('contentTabSongs');

    if(tab === 'news') {
        btnNews.style.background = 'white';
        btnNews.style.color = 'var(--primary)';
        btnSongs.style.background = 'transparent';
        btnSongs.style.color = 'white';
        contentNews.style.display = 'block';
        contentSongs.style.display = 'none';
    } else {
        btnSongs.style.background = 'white';
        btnSongs.style.color = 'var(--primary)';
        btnNews.style.background = 'transparent';
        btnNews.style.color = 'white';
        contentSongs.style.display = 'block';
        contentNews.style.display = 'none';
    }
}

function sendAdminMessage() {
    const msg = document.getElementById('adminMsgInput').value.trim();
    if(!msg) return;
    
    db.collection('messages').add({
        text: msg,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        sender: currentUser.displayName || 'Admin'
    }).then(() => {
        document.getElementById('adminMsgInput').value = '';
        showToast('បានផ្ញើសារជូនដំណឹងរួចរាល់', 'success', 'create');
    }).catch((err) => {
        showToast('មិនអាចផ្ញើសារបានទេ៖ ' + err.message, 'error');
    });
}

function loadAdminMessages() {
    db.collection('messages').orderBy('createdAt', 'desc').limit(30).onSnapshot(snapshot => {
        const container = document.getElementById('newsListContainer');
        if (snapshot.empty) {
            container.innerHTML = `
                <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; height: 60vh; color: #94a3b8;">
                    <i class="fa-regular fa-folder-open" style="font-size: 3.5rem; margin-bottom: 15px; color: #cbd5e1;"></i>
                    <div style="font-size: 1.1rem; font-weight: 600; color: #64748b;">គ្មានព័ត៌មានទេ</div>
                </div>`;
            return;
        }
        
        let html = '';
        snapshot.forEach(doc => {
            const data = doc.data();
            let dateStr = 'ថ្មីៗ';
            if (data.createdAt) {
                const d = new Date(data.createdAt.toDate());
                dateStr = d.toLocaleDateString('km-KH') + ' | ' + d.toLocaleTimeString('km-KH', {hour: '2-digit', minute:'2-digit'});
            }
            
            html += `
                <div style="background: white; padding: 15px; border-radius: 12px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); text-align: left;">
                    <div style="display: flex; gap: 12px; align-items: flex-start;">
                        <div style="background: rgba(37, 99, 235, 0.1); color: var(--primary); width: 35px; height: 35px; border-radius: 50%; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1rem;">
                            <i class="fa-solid fa-envelope-open-text"></i>
                        </div>
                        <div>
                            <div style="font-size: 0.9rem; color: var(--text); font-weight: 600; line-height: 1.4; margin-bottom: 6px;">
                                ${escapeHtml(data.text)}
                            </div>
                            <div style="font-size: 0.72rem; color: var(--text-muted);">
                                ${dateStr}
                            </div>
                        </div>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    });
}

function renderNewSongsTab() {
    const container = document.getElementById('newSongsListContainer');
    if(!songsList || songsList.length === 0) {
        container.innerHTML = `
            <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; height: 60vh; color: #94a3b8;">
                <i class="fa-solid fa-music" style="font-size: 3.5rem; margin-bottom: 15px; color: #cbd5e1;"></i>
                <div style="font-size: 1.1rem; font-weight: 600; color: #64748b;">គ្មានព័ត៌មានទេ</div>
            </div>`;
        return;
    }

    const top20 = songsList.slice(0, 20);
    
    let html = '';
    top20.forEach((song, index) => {
        html += `
            <div onclick="openFullScreenModal('${escapeHtml(song.id)}'); closeModal('notificationModal');" style="background: white; padding: 12px 15px; border-radius: 12px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); display: flex; align-items: center; gap: 12px; cursor: pointer; transition: 0.2s;">
                <div style="font-weight: 800; font-size: 1rem; color: var(--primary); width: 25px; text-align: center;">
                    ${index + 1}
                </div>
                <div style="flex: 1; font-size: 0.9rem; font-weight: 600; color: var(--text); overflow: hidden; white-space: nowrap; text-overflow: ellipsis;">
                    ${escapeHtml(song.title)}
                </div>
                <div style="background: rgba(37,99,235,0.1); color: var(--primary); padding: 4px 8px; border-radius: 20px; font-size: 0.65rem; font-weight: bold;">
                    <i class="fa-solid fa-play"></i>
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}

function openAcledaNotifScreen() {
    document.getElementById('acledaNotifScreen').style.display = 'block';
    document.body.classList.add('no-scroll');
    
    const dot = document.getElementById('navNotifDot');
    if(dot) dot.style.display = 'none';

    switchAcledaTab('news');
    loadAcledaAdminMessages();
    renderAcledaNewSongs();
}

function closeAcledaNotifScreen() {
    document.getElementById('acledaNotifScreen').style.display = 'none';
    document.body.classList.remove('no-scroll');
}

function switchAcledaTab(tabName) {
    const btnNews = document.getElementById('tabBtnNews');
    const btnSongs = document.getElementById('tabBtnSongs');
    const contentNews = document.getElementById('tabContentNews');
    const contentSongs = document.getElementById('tabContentSongs');

    if (tabName === 'news') {
        btnNews.style.background = 'white';
        btnNews.style.color = '#0f3566';
        btnSongs.style.background = 'transparent';
        btnSongs.style.color = 'white';
        contentNews.style.display = 'block';
        contentSongs.style.display = 'none';
    } else {
        btnSongs.style.background = 'white';
        btnSongs.style.color = '#0f3566';
        btnNews.style.background = 'transparent';
        btnNews.style.color = 'white';
        contentSongs.style.display = 'block';
        contentNews.style.display = 'none';
    }
}

function sendAdminMessage() {
    const msg = document.getElementById('adminMsgInput').value.trim();
    if(!msg) return;
    
    db.collection('messages').add({
        text: msg,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        sender: currentUser ? currentUser.displayName : 'Admin'
    }).then(() => {
        document.getElementById('adminMsgInput').value = '';
        showToast('បានផ្ញើសារជូនដំណឹងរួចរាល់', 'success', 'create');
    }).catch((err) => {
        showToast('មិនអាចផ្ញើសារបានទេ៖ ' + err.message, 'error');
    });
}

function openModernNotifScreen() {
    const screen = document.getElementById('modernNotifScreen');
    lockModernNotifBackgroundScroll();
    portalModernNotifScreen(screen);
    screen.classList.remove('chat-open');
    const chatButton = document.getElementById('modernNotifChatFab');
    if (chatButton) chatButton.setAttribute('aria-expanded', 'false');
    screen.style.display = 'flex';
    document.body.classList.add('no-scroll');
    document.body.classList.add('modern-notif-open');
    setupModernNotifViewport();
    
    const dot = document.getElementById('navNotifDot');
    if(dot) dot.style.display = 'none';

    screen.dataset.activeTab = 'news';
    loadModernAdminMessages();
}

function closeModernNotifScreen() {
    const screen = document.getElementById('modernNotifScreen');
    closeAllModernNotifMenus();
    closeModernNotifComposer();
    if (modernNotifMessagesUnsubscribe) {
        modernNotifMessagesUnsubscribe();
        modernNotifMessagesUnsubscribe = null;
    }
    screen.style.display = 'none';
    screen.classList.remove('keyboard-open');
    screen.style.removeProperty('--modern-notif-viewport-height');
    screen.style.removeProperty('--modern-notif-viewport-top');
    document.body.classList.remove('no-scroll');
    document.body.classList.remove('modern-notif-open');
    unlockModernNotifBackgroundScroll();
}

function openModernNotifComposer() {
    const screen = document.getElementById('modernNotifScreen');
    if (screen.dataset.activeTab !== 'news') return;
    screen.classList.add('chat-open');
    document.getElementById('modernNotifChatFab').setAttribute('aria-expanded', 'true');
}

function closeModernNotifComposer() {
    const screen = document.getElementById('modernNotifScreen');
    const messageInput = document.getElementById('modAdminMsgInput');
    const mentionSearch = document.getElementById('modSongMentionSearch');
    const activeElement = document.activeElement;
    if (activeElement && (activeElement === messageInput || activeElement === mentionSearch)) {
        activeElement.blur();
    }
    if (screen) screen.classList.remove('chat-open');
    const chatButton = document.getElementById('modernNotifChatFab');
    if (chatButton) chatButton.setAttribute('aria-expanded', 'false');
}

function setupModernNotifComposer() {
    if (modernNotifComposerListenersAttached) return;

    const composer = document.getElementById('modAdminMsgComposer');
    const mentionResults = document.getElementById('modSongMentionResults');
    if (!composer || !mentionResults) return;

    composer.addEventListener('click', event => {
        const toggle = event.target.closest('#modSongMentionToggle');
        if (toggle) {
            const panel = document.getElementById('modSongMentionPanel');
            const isOpening = panel.hidden;
            panel.hidden = !isOpening;
            toggle.setAttribute('aria-expanded', String(isOpening));
            if (isOpening) {
                const search = document.getElementById('modSongMentionSearch');
                const results = document.getElementById('modSongMentionResults');
                search.value = '';
                results.hidden = true;
                results.innerHTML = '';
            }
            return;
        }

        const removeMention = event.target.closest('#modSongMentionRemove');
        if (removeMention) {
            setModernSongMention(null);
            return;
        }

        const result = event.target.closest('[data-song-mention-id]');
        if (result && mentionResults.contains(result)) {
            const song = (Array.isArray(songsList) ? songsList : [])
                .find(item => item.id === result.dataset.songMentionId);
            if (song) setModernSongMention(song, true);
        }
    });

    document.addEventListener('click', event => {
        if (event.target.closest('.modern-notif-card-menu')) return;
        if (!event.target.closest('#modAdminMsgComposer')) {
            const mentionPanel = document.getElementById('modSongMentionPanel');
            const mentionToggle = document.getElementById('modSongMentionToggle');
            if (mentionPanel) mentionPanel.hidden = true;
            if (mentionToggle) mentionToggle.setAttribute('aria-expanded', 'false');
        }
        closeAllModernNotifMenus();
    });

    document.addEventListener('keydown', event => {
        if (event.key !== 'Escape') return;
        closeAllModernNotifMenus();
    });

    modernNotifComposerListenersAttached = true;
}

function searchModernSongMentions(query) {
    const results = document.getElementById('modSongMentionResults');
    if (!results) return;
    const normalizedQuery = String(query || '').trim().toLocaleLowerCase();
    if (!normalizedQuery) {
        results.hidden = true;
        results.innerHTML = '';
        return;
    }

    const matchingSongs = (Array.isArray(songsList) ? songsList : [])
        .filter(song => String(song.title || '').toLocaleLowerCase().includes(normalizedQuery))
        .slice(0, 8);

    if (!matchingSongs.length) {
        results.innerHTML = '<div class="modern-notif-mention-empty">រកមិនឃើញបទចម្រៀងទេ</div>';
        results.hidden = false;
        return;
    }

    results.innerHTML = matchingSongs.map(song => `
        <button type="button" class="modern-notif-mention-result" data-song-mention-id="${escapeHtml(song.id)}">
            <i class="fa-solid fa-music"></i>
            <span>${escapeHtml(song.title || 'គ្មានចំណងជើង')}</span>
        </button>`).join('');
    results.hidden = false;
}

function setModernSongMention(song, keepPickerOpen = false) {
    pendingModernSongMention = song
        ? { id: String(song.id), title: String(song.title || '') }
        : null;

    const panel = document.getElementById('modSongMentionPanel');
    const toggle = document.getElementById('modSongMentionToggle');
    const search = document.getElementById('modSongMentionSearch');
    const results = document.getElementById('modSongMentionResults');
    const selection = document.getElementById('modSongMentionSelection');
    const title = document.getElementById('modSongMentionTitle');
    const statusFields = document.getElementById('modSongMentionStatus');
    const chatInput = document.getElementById('modAdminMsgChatInput');

    if (results) {
        results.hidden = true;
        results.innerHTML = '';
    }
    if (search) search.value = '';
    if (selection) selection.hidden = !pendingModernSongMention;
    if (statusFields) statusFields.hidden = !pendingModernSongMention;
    if (chatInput) chatInput.classList.toggle('has-song-mention', Boolean(pendingModernSongMention));
    if (title && pendingModernSongMention) title.textContent = pendingModernSongMention.title;
    if (panel) panel.hidden = !pendingModernSongMention || !keepPickerOpen;
    if (toggle) toggle.setAttribute('aria-expanded', String(Boolean(pendingModernSongMention && keepPickerOpen)));
    if (!pendingModernSongMention) {
        const status = document.getElementById('modSongStatusSelect');
        if (status) status.value = 'updated';
    }
}

function getModernSongMentionStatus() {
    const status = document.getElementById('modSongStatusSelect');
    return status && status.value === 'pending' ? 'pending' : 'updated';
}

function sendModernAdminMessage() {
    if (!isAdmin) {
        showToast('មានតែ Admin ប៉ុណ្ណោះអាចគ្រប់គ្រងសារជូនដំណឹងបាន', 'error');
        return;
    }

    if (modernNotifMessageSending) return;

    const messageInput = document.getElementById('modAdminMsgInput');
    const msg = messageInput.value.trim();
    if (!msg) {
        messageInput.focus();
        return;
    }
    if (msg.length > 1000) {
        showToast('សារមិនអាចវែងជាង ១,០០០ តួអក្សរបានទេ', 'warning');
        return;
    }

    const submitButton = document.getElementById('modAdminMsgSubmit');
    const wasEditing = Boolean(editingModernMessageId);
    modernNotifMessageSending = true;
    submitButton.disabled = true;
    const mentionData = pendingModernSongMention ? {
        songId: pendingModernSongMention.id,
        songTitle: pendingModernSongMention.title,
        songStatus: getModernSongMentionStatus()
    } : {};

    const saveRequest = editingModernMessageId
        ? db.collection('messages').doc(editingModernMessageId).update({
            text: msg,
            editedAt: firebase.firestore.FieldValue.serverTimestamp(),
            songId: pendingModernSongMention ? mentionData.songId : firebase.firestore.FieldValue.delete(),
            songTitle: pendingModernSongMention ? mentionData.songTitle : firebase.firestore.FieldValue.delete(),
            songStatus: pendingModernSongMention ? mentionData.songStatus : firebase.firestore.FieldValue.delete()
        })
        : db.collection('messages').add({
            text: msg,
            createdAt: firebase.firestore.FieldValue.serverTimestamp(),
            sender: currentUser ? currentUser.displayName : 'Admin',
            ...mentionData
        });

    saveRequest.then(() => {
        cancelModernMessageEdit();
        showToast(
            wasEditing ? 'បានកែសារជូនដំណឹងរួចរាល់' : 'បានផ្ញើសារជូនដំណឹងរួចរាល់',
            'success',
            wasEditing ? 'success' : 'create'
        );
    }).catch((err) => {
        console.error('Unable to save notification message:', err);
        showToast('មិនអាចរក្សាទុកសារបានទេ៖ ' + err.message, 'error');
    }).finally(() => {
        modernNotifMessageSending = false;
        submitButton.disabled = false;
    });
}

function updateModernNotifCharacterCount() {
    const messageInput = document.getElementById('modAdminMsgInput');
    const counter = document.getElementById('modAdminMsgCount');
    if (!messageInput || !counter) return;
    counter.textContent = `${messageInput.value.length}/1000`;
    messageInput.style.height = 'auto';
    const maxHeight = 160;
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, maxHeight)}px`;
    messageInput.style.overflowY = messageInput.scrollHeight > maxHeight ? 'auto' : 'hidden';
}

function editModernAdminMessage(button) {
    if (!isAdmin) return;
    const floatingItems = button.closest('.modern-notif-menu-items.is-floating');
    const card = button.closest('[data-message-id]') || (floatingItems && floatingItems.__modernNotifOwnerCard);
    const messageText = card && card.querySelector('.modern-notif-message-text');
    const messageInput = document.getElementById('modAdminMsgInput');
    if (!messageText || !messageInput) return;

    editingModernMessageId = card.dataset.messageId;
    if (card.dataset.songId) {
        setModernSongMention({ id: card.dataset.songId, title: card.dataset.songTitle || '' });
        const status = document.getElementById('modSongStatusSelect');
        if (status) status.value = card.dataset.songStatus === 'pending' ? 'pending' : 'updated';
    } else {
        setModernSongMention(null);
    }
    messageInput.value = messageText.textContent;
    document.getElementById('modAdminMsgComposer').classList.add('is-editing');
    document.getElementById('modAdminMsgComposerLabel').textContent = 'កំពុងកែសារជូនដំណឹង';
    const submitButton = document.getElementById('modAdminMsgSubmit');
    submitButton.setAttribute('aria-label', 'រក្សាទុកការកែ');
    submitButton.title = 'រក្សាទុកការកែ';
    document.getElementById('modAdminMsgSubmitIcon').className = 'fa-solid fa-floppy-disk';
    document.getElementById('modCancelMessageEdit').hidden = false;
    updateModernNotifCharacterCount();
    messageInput.focus();
    messageInput.setSelectionRange(messageInput.value.length, messageInput.value.length);
}

function cancelModernMessageEdit() {
    editingModernMessageId = null;
    const messageInput = document.getElementById('modAdminMsgInput');
    const composer = document.getElementById('modAdminMsgComposer');
    const submitButton = document.getElementById('modAdminMsgSubmit');
    const cancelButton = document.getElementById('modCancelMessageEdit');
    if (messageInput) messageInput.value = '';
    if (composer) composer.classList.remove('is-editing');
    const composerLabel = document.getElementById('modAdminMsgComposerLabel');
    if (composerLabel) composerLabel.textContent = 'សរសេរព័ត៌មានជូនអ្នកប្រើ';
    if (submitButton) {
        submitButton.setAttribute('aria-label', 'បង្ហោះព័ត៌មាន');
        submitButton.title = 'បង្ហោះព័ត៌មាន';
    }
    const submitIcon = document.getElementById('modAdminMsgSubmitIcon');
    if (submitIcon) submitIcon.className = 'fa-solid fa-paper-plane';
    if (cancelButton) cancelButton.hidden = true;
    setModernSongMention(null);
    updateModernNotifCharacterCount();
}

function closeAllModernNotifMenus() {
    document.querySelectorAll('.modern-notif-menu-items.is-floating').forEach(items => {
        const ownerMenu = items.__modernNotifOwnerMenu;
        items.classList.remove('is-floating');
        items.removeAttribute('style');
        if (ownerMenu) ownerMenu.appendChild(items);
        items.__modernNotifOwnerMenu = null;
        items.__modernNotifOwnerCard = null;
    });

    document.querySelectorAll('.modern-notif-card-menu.is-open').forEach(menu => {
        menu.classList.remove('is-open');
        const trigger = menu.querySelector('[data-message-action="menu"]');
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
    });
}

function openFloatingModernNotifMenu(menu, button) {
    closeAllModernNotifMenus();
    const items = menu.querySelector('.modern-notif-menu-items');
    const screen = document.getElementById('modernNotifScreen');
    if (!items || !screen) return;

    menu.classList.add('is-open');
    button.setAttribute('aria-expanded', 'true');
    screen.appendChild(items);
    items.classList.add('is-floating');
    items.__modernNotifOwnerMenu = menu;
    items.__modernNotifOwnerCard = menu.closest('[data-message-id]');

    const rect = button.getBoundingClientRect();
    const width = 142;
    const height = items.offsetHeight || 74;
    const viewportWidth = window.visualViewport ? window.visualViewport.width : window.innerWidth;
    const viewportHeight = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    const left = Math.max(8, Math.min(rect.right - width, viewportWidth - width - 8));
    let top = rect.bottom + 4;
    if (top + height > viewportHeight - 8) top = Math.max(8, rect.top - height - 4);

    items.style.left = `${left}px`;
    items.style.top = `${top}px`;
}

function deleteModernAdminMessage(messageId) {
    if (!isAdmin) return;
    showCustomConfirm(
        'លុបព័ត៌មាននេះ?',
        'ព័ត៌មាននេះនឹងត្រូវលុបចេញពីការជូនដំណឹងសម្រាប់អ្នកប្រើទាំងអស់។',
        () => {
            db.collection('messages').doc(messageId).delete()
                .then(() => {
                    if (editingModernMessageId === messageId) cancelModernMessageEdit();
                    showToast('បានលុបព័ត៌មានរួចរាល់', 'success', 'delete');
                })
                .catch((err) => {
                    console.error('Unable to delete notification message:', err);
                    showToast('មិនអាចលុបព័ត៌មានបានទេ៖ ' + err.message, 'error');
                });
        }
    );
}

function renderModernNotificationMessage(doc, dateStr) {
    const data = doc.data();
    const editedLabel = data.editedAt ? '<span class="modern-notif-edited-label">បានកែ</span>' : '';
    const songStatus = data.songStatus === 'pending' ? 'pending' : 'updated';
    const songMention = data.songId && data.songTitle ? `
        <div class="modern-notif-song-mention">
            <i class="fa-solid fa-music"></i>
            <span class="modern-notif-song-title">${escapeHtml(data.songTitle)}</span>
            <span class="modern-notif-song-status ${songStatus}">${songStatus === 'pending' ? 'មិនទាន់កែ' : 'បានកែ'}</span>
        </div>` : '';
    const adminActions = isAdmin ? `
        <div class="modern-notif-card-menu">
            <button type="button" class="modern-notif-menu-trigger" data-message-action="menu" aria-label="ជម្រើសសារ" aria-expanded="false" title="ជម្រើសសារ">
                <i class="fa-solid fa-ellipsis"></i>
            </button>
            <div class="modern-notif-menu-items">
                <button type="button" data-message-action="edit"><i class="fa-solid fa-pen"></i> កែសារ</button>
                <button type="button" class="is-danger" data-message-action="delete"><i class="fa-solid fa-trash"></i> លុបសារ</button>
            </div>
        </div>` : '';

    return `
        <article class="modern-notif-card" data-message-id="${escapeHtml(doc.id)}"
            data-song-id="${escapeHtml(data.songId || '')}"
            data-song-title="${escapeHtml(data.songTitle || '')}"
            data-song-status="${songStatus}">
            <div class="modern-notif-card-icon"><i class="fa-solid fa-bullhorn"></i></div>
            <div class="modern-notif-card-main">
                <div class="modern-notif-card-top">
                    <span class="modern-notif-card-label">ព័ត៌មានថ្មីៗ</span>
                    <span class="modern-notif-card-time">${dateStr}${editedLabel}</span>
                    ${adminActions}
                </div>
                <div class="modern-notif-message-text">${escapeHtml(data.text || '')}</div>
                ${songMention}
            </div>
        </article>`;
}

function loadModernAdminMessages() {
    const container = document.getElementById('modNewsList');
    if (!container) return;
    if (modernNotifMessagesUnsubscribe) modernNotifMessagesUnsubscribe();

    if (!container.dataset.actionsBound) {
        container.addEventListener('click', event => {
            const button = event.target.closest('[data-message-action]');
            const isFloatingAction = button && button.closest('.modern-notif-menu-items.is-floating');
            if (!button || (!container.contains(button) && !isFloatingAction)) return;
            if (button.dataset.messageAction === 'menu') {
                const menu = button.closest('.modern-notif-card-menu');
                const willOpen = !menu.classList.contains('is-open');
                if (willOpen) openFloatingModernNotifMenu(menu, button);
                else closeAllModernNotifMenus();
                return;
            }
            const menu = button.closest('.modern-notif-card-menu');
            if (menu) {
                closeAllModernNotifMenus();
            }
            if (button.dataset.messageAction === 'edit') editModernAdminMessage(button);
            if (button.dataset.messageAction === 'delete') {
                const floatingItems = button.closest('.modern-notif-menu-items.is-floating');
                const card = button.closest('[data-message-id]') || (floatingItems && floatingItems.__modernNotifOwnerCard);
                if (card) deleteModernAdminMessage(card.dataset.messageId);
            }
        });
        container.dataset.actionsBound = 'true';
    }

    modernNotifMessagesUnsubscribe = db.collection('messages').orderBy('createdAt', 'desc').limit(30).onSnapshot(snapshot => {
        const container = document.getElementById('modNewsList');
        if(!container) return;
        
        if (snapshot.empty) {
            container.innerHTML = `
                <div class="modern-notif-state">
                    <i class="fa-regular fa-bell-slash"></i>
                    <strong>គ្មានព័ត៌មានទេ</strong>
                    <span>ព័ត៌មានថ្មីៗនឹងបង្ហាញនៅទីនេះ។</span>
                </div>`;
            return;
        }
        
        let html = '';
        snapshot.forEach(doc => {
            const data = doc.data();
            let dateStr = 'ថ្មីៗ';
            if (data.createdAt) {
                const d = new Date(data.createdAt.toDate());
                const khmerMonths = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
                dateStr = d.getDate() + ' ' + khmerMonths[d.getMonth()] + ' ' + d.getFullYear() + ' • ' + d.toLocaleTimeString('km-KH', {hour: '2-digit', minute:'2-digit'});
            }
            html += renderModernNotificationMessage(doc, dateStr);
        });
        container.innerHTML = html;
    }, error => {
        console.error('Unable to load notification messages:', error);
        container.innerHTML = `
            <div class="modern-notif-state">
                <i class="fa-solid fa-triangle-exclamation"></i>
                <strong>មិនអាចទាញយកព័ត៌មានបានទេ</strong>
                <span>សូមពិនិត្យអ៊ីនធឺណិត ហើយបើកផ្ទាំងនេះម្ដងទៀត។</span>
            </div>`;
    });
}

function renderModernNewSongs() {
    const container = document.getElementById('modSongsList');
    if(!container) return;
    
    const recentSongs = (Array.isArray(songsList) ? songsList : [])
        .map(song => {
            const timestamp = song.createdAt;
            let createdAt = null;
            let seconds = null;
            let nanoseconds = 0;

            if (timestamp instanceof Date) {
                createdAt = timestamp;
                const milliseconds = timestamp.getTime();
                seconds = Math.floor(milliseconds / 1000);
                nanoseconds = (milliseconds - seconds * 1000) * 1000000;
            } else if (timestamp && Number.isFinite(timestamp.seconds)) {
                seconds = timestamp.seconds;
                nanoseconds = Number.isFinite(timestamp.nanoseconds) ? timestamp.nanoseconds : 0;
                createdAt = new Date(seconds * 1000 + nanoseconds / 1000000);
            } else if (timestamp && typeof timestamp.toDate === 'function') {
                createdAt = timestamp.toDate();
                const milliseconds = createdAt.getTime();
                seconds = Math.floor(milliseconds / 1000);
                nanoseconds = (milliseconds - seconds * 1000) * 1000000;
            } else if (typeof timestamp === 'string') {
                const milliseconds = Date.parse(timestamp);
                if (Number.isFinite(milliseconds)) {
                    seconds = Math.floor(milliseconds / 1000);
                    nanoseconds = (milliseconds - seconds * 1000) * 1000000;
                    createdAt = new Date(milliseconds);
                }
            }

            return createdAt && Number.isFinite(createdAt.getTime())
                ? { song, createdAt, seconds, nanoseconds }
                : null;
        })
        .filter(Boolean)
        .sort((a, b) => b.seconds - a.seconds || b.nanoseconds - a.nanoseconds)
        .slice(0, 20);

    if (recentSongs.length === 0) {
        container.innerHTML = `
            <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; flex: 1; color: var(--text-muted);">
                <div style="width: 80px; height: 80px; background: var(--card-bg); border-radius: 50%; display: flex; justify-content: center; align-items: center; margin-bottom: 15px; box-shadow: 0 10px 25px rgba(0,0,0,0.05);">
                    <i class="fa-solid fa-music" style="font-size: 2rem; color: var(--border);"></i>
                </div>
                <div style="font-size: 1.1rem; font-weight: 700; color: var(--text);">មិនទាន់មានបទចម្រៀងថ្មីទេ</div>
            </div>`;
        return;
    }

    let html = '';
    const khmerMonths = ["មករា", "កុម្ភៈ", "មីនា", "មេសា", "ឧសភា", "មិថុនា", "កក្កដា", "សីហា", "កញ្ញា", "តុលា", "វិច្ឆិកា", "ធ្នូ"];
    
    recentSongs.forEach(({ song, createdAt }) => {
        const dateStr = createdAt.getDate() + ' ' + khmerMonths[createdAt.getMonth()] + ' ' +
            createdAt.getFullYear() + ' • ' +
            createdAt.toLocaleTimeString('km-KH', { hour: '2-digit', minute: '2-digit' });

        let coverHtml = '';
        const imageUrl = safeImageUrl(song.imageUrl);
        if (imageUrl) {
            coverHtml = `<img src="${escapeHtml(imageUrl)}" style="width: 100%; height: 100%; object-fit: cover;" alt="cover">`;
        } else {
            coverHtml = `<i class="fa-solid fa-music"></i>`;
        }

        html += `
            <div onclick="openFullScreenModal('${escapeHtml(song.id)}'); closeModernNotifScreen();" style="background: var(--card-bg); border-radius: 16px; padding: 12px; display: flex; align-items: center; gap: 15px; box-shadow: 0 4px 12px rgba(0,0,0,0.03); border: 1px solid var(--border); cursor: pointer; transition: transform 0.2s;">
                <div style="background: var(--bg); color: var(--primary); width: 55px; height: 55px; border-radius: 12px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.5rem; overflow: hidden;">
                    ${coverHtml}
                </div>
                <div style="flex: 1; overflow: hidden;">
                    <div style="font-size: 1rem; color: var(--text); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-bottom: 4px;">${escapeHtml(song.title)}</div>
                    <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 600;">🎤 ${escapeHtml(song.artist || 'មិនស្គាល់')} • ${dateStr}</div>
                </div>
                <div style="background: rgba(37,99,235,0.1); color: var(--primary); width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 0.9rem;">
                    <i class="fa-solid fa-play"></i>
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}
// មុខងារចុច Share និង Save ពីផ្ទាំង Full Screen
function handleFullScreenAction(action) {
    if (typeof currentFullscreenIndex === 'undefined' || typeof currentFilteredSongs === 'undefined') return;
    
    const song = currentFilteredSongs[currentFullscreenIndex];
    if (!song) return;

    if (action === 'share') {
        shareSongImage(song.id);
    } else if (action === 'save') {
        downloadSongAction(song.id); 
    }
}
// បន្ថែមមុខងារចុចលើអេក្រង់ដើម្បី លាក់/បង្ហាញ UI (Telegram Style)
document.addEventListener('DOMContentLoaded', () => {
    const imgContainer = document.getElementById('fullScreenImgContainer');
    
    if (imgContainer) {
        imgContainer.addEventListener('click', (e) => {
            // ការពារកុំឱ្យបិទបើក UI ពេលចុចចំលើប៊ូតុង ឬផ្ទាំងអត្ថបទ
            if (e.target.closest('button') || 
                e.target.closest('.transpose-controls') || 
                e.target.closest('.fullscreen-header')) {
                return;
            }
            
            // ការពារមិនឱ្យវាធ្វើការពេលកំពុង Zoom ឬអូស
            if (typeof isDragging !== 'undefined' && isDragging) return;
            if (typeof isPinching !== 'undefined' && isPinching) return;

            const modal = document.getElementById('fullScreenModal');
            if (modal && modal.classList.contains('active')) {
                modal.classList.toggle('ui-hidden');
                
                // ប្រសិនបើ UI ត្រូវលាក់, ត្រូវបិទផ្ទាំង Tools និង Metronome ផងដែរ
                if (modal.classList.contains('ui-hidden')) {
                    const toolsPanel = document.getElementById('transposeControls');
                    const metroPanel = document.getElementById('metronomePanel');
                    
                    if (toolsPanel) toolsPanel.classList.remove('show-tools');
                    if (metroPanel) metroPanel.style.display = 'none';
                }
            }
        });
    }
});
/* =========================================
   1. មុខងារ Pull-to-Refresh (ទាញចុះក្រោមដើម្បី Update)
========================================= */
document.addEventListener('DOMContentLoaded', () => {
    let ptrStartY = 0;
    let ptrCurrentY = 0;
    let isPulling = false;
    let ptrViewId = null;
    let ptrResetTimeout = null;
    const ptrIndicator = document.getElementById('ptr-indicator');
    const ptrIcon = document.querySelector('.ptr-icon');

    if (!ptrIndicator) return;

    const getActiveRefreshView = () => document.querySelector('#viewHome.active, #viewSongs.active');
    const resetPullToRefresh = () => {
        if (ptrResetTimeout !== null) {
            clearTimeout(ptrResetTimeout);
            ptrResetTimeout = null;
        }
        isPulling = false;
        ptrViewId = null;
        ptrStartY = 0;
        ptrCurrentY = 0;
        ptrIndicator.classList.remove('ptr-loading');
        ptrIndicator.style.top = '-50px';
    };
    window.cancelPullToRefresh = resetPullToRefresh;

    // ចាប់ផ្តើមប៉ះ
    document.addEventListener('touchstart', (e) => {
        const activeView = getActiveRefreshView();
        // អនុញ្ញាតឱ្យទាញបាន តែពេលអេក្រង់នៅខាងលើគេ (Scroll Top = 0)
        if (e.touches.length === 1 && activeView && activeView.contains(e.target) && window.scrollY === 0) {
            ptrStartY = e.touches[0].screenY;
            ptrCurrentY = ptrStartY;
            ptrViewId = activeView.id;
            isPulling = true;
        } else {
            isPulling = false;
            ptrViewId = null;
        }
    }, { passive: true });

    // កំពុងអូសចុះក្រោម
    document.addEventListener('touchmove', (e) => {
        if (!isPulling) return;
        const activeView = getActiveRefreshView();
        if (e.touches.length !== 1 || !activeView || activeView.id !== ptrViewId) {
            resetPullToRefresh();
            return;
        }
        ptrCurrentY = e.touches[0].screenY;
        const pullDistance = ptrCurrentY - ptrStartY;
        
        if (pullDistance > 0 && window.scrollY === 0) {
            // ទាញរង្វង់ចុះមកក្រោមបណ្តើរៗ តែលីមីតត្រឹម 65px
            const translateY = Math.min(pullDistance * 0.4, 65);
            ptrIndicator.style.top = `${translateY - 40}px`; // -40px គឺទីតាំងលាក់ដើម
            // បង្វិល Icon តាមទំហំដែលបានទាញ
            if (ptrIcon) ptrIcon.style.transform = `rotate(${translateY * 4}deg)`;
        }
    }, { passive: true });

    // លែងដៃ
    document.addEventListener('touchend', () => {
        if (!isPulling) return;
        isPulling = false;
        const refreshViewId = ptrViewId;
        ptrViewId = null;
        const activeView = getActiveRefreshView();
        if (!refreshViewId || !activeView || activeView.id !== refreshViewId) {
            resetPullToRefresh();
            return;
        }
        const pullDistance = ptrCurrentY - ptrStartY;
        
        // បើទាញចុះក្រោមលើសពី 100px នោះយើងចាត់ទុកថាជាការ Refresh
        if (pullDistance > 100 && window.scrollY === 0) {
            ptrIndicator.classList.add('ptr-loading');
            ptrIndicator.style.top = '15px'; // ទម្លាក់រង្វង់មកនៅចំកណ្តាល
            vibratePhone(30); // ញ័រតិចៗ
            
            // ទាញទិន្នន័យ និងធ្វើ render តែលើផ្ទាំងដែលចាប់ផ្ដើម gesture
            if (typeof fetchAllSongsSilently === 'function') {
                fetchAllSongsSilently('default', refreshViewId);
            }
            
            // បិទរង្វង់វិលវិញក្រោយ ២វិនាទី
            if (ptrResetTimeout !== null) clearTimeout(ptrResetTimeout);
            ptrResetTimeout = setTimeout(() => {
                ptrResetTimeout = null;
                ptrIndicator.classList.remove('ptr-loading');
                ptrIndicator.style.top = '-50px';
                const currentView = getActiveRefreshView();
                if (currentView && currentView.id === refreshViewId) {
                    showToast('ទិន្នន័យត្រូវបានធ្វើបច្ចុប្បន្នភាព', 'success');
                }
            }, 1500);
            
        } else {
            // បើទាញមិនដល់កំណត់ ឱ្យវាលោតទៅលាក់ខ្លួនវិញ
            resetPullToRefresh();
        }
        ptrStartY = 0;
        ptrCurrentY = 0;
    });

    document.addEventListener('touchcancel', () => {
        resetPullToRefresh();
    }, { passive: true });
});

/* =========================================
   2. មុខងារ Ripple Effect (រលកពន្លឺពេលម្រាមដៃប៉ះកាត)
========================================= */
document.addEventListener('click', function (e) {
    // កំណត់គោលដៅតែលើ Card ឬ Item ដែលយើងចង់ឱ្យមាន Effect
    const target = e.target.closest('.song-card, .modern-landscape-card, .modern-square-card, .folder-card, .settings-item');
    if (!target) return;

    // គណនាទីតាំងម្រាមដៃ និងទំហំរបស់កាត
    const rect = target.getBoundingClientRect();
    const ripple = document.createElement('span');
    const diameter = Math.max(rect.width, rect.height);
    const radius = diameter / 2;

    ripple.style.width = ripple.style.height = `${diameter}px`;
    ripple.style.left = `${e.clientX - rect.left - radius}px`;
    ripple.style.top = `${e.clientY - rect.top - radius}px`;
    ripple.classList.add('ripple-effect');

    // លុបរលកចាស់ចោលបើសិនមាន
    const existingRipple = target.querySelector('.ripple-effect');
    if (existingRipple) {
        existingRipple.remove();
    }

    target.appendChild(ripple);
    
    // លុបរលកថ្មីចោលវិញក្រោយពេលចលនាដើរចប់ (0.6s)
    setTimeout(() => {
        ripple.remove();
    }, 600);
});
/* =========================================
   មុខងារ Swipe-to-Go-Back (អូសពីគែមអេក្រង់ដើម្បីថយក្រោយ ស្ទីល iOS)
========================================= */
document.addEventListener('DOMContentLoaded', () => {
    let edgeStartX = 0;
    let edgeStartY = 0;
    let isEdgeSwiping = false;
    const edgeThreshold = 30; // អនុញ្ញាតឱ្យអូសបាន តែពេលចាប់ផ្តើមពីគែមអេក្រង់ (តិចជាង 30px)

    document.addEventListener('touchstart', (e) => {
        // កុំដំណើរការបើមានម្រាមដៃច្រើន (ឧ. កំពុង Zoom) 
        if (e.touches.length > 1 || (typeof scale !== 'undefined' && scale > 1)) return;
        
        const touch = e.touches[0];
        // ឆែកមើលថាតើម្រាមដៃស្ថិតនៅគែមខាងឆ្វេងអេក្រង់ដែរឬទេ
        if (touch.clientX < edgeThreshold) {
            edgeStartX = touch.clientX;
            edgeStartY = touch.clientY;
            isEdgeSwiping = true;
        }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
        if (!isEdgeSwiping) return;
        const touch = e.touches[0];
        const diffX = touch.clientX - edgeStartX;
        const diffY = touch.clientY - edgeStartY;

        // បើអ្នកប្រើប្រាស់អូសឡើងលើ ឬចុះក្រោមខ្លាំងជាងឆ្វេងស្តាំ គឺផ្តាច់ការថយក្រោយ
        if (Math.abs(diffY) > Math.abs(diffX)) {
            isEdgeSwiping = false;
            return;
        }
    }, { passive: true });

    document.addEventListener('touchend', (e) => {
        if (!isEdgeSwiping) return;
        isEdgeSwiping = false;
        
        const touch = e.changedTouches[0];
        const diffX = touch.clientX - edgeStartX;
        
        // បើអូសពីឆ្វេងទៅស្តាំលើសពី 80px នោះយើងចាត់ទុកថាជាការបញ្ជា "Back"
        if (diffX > 80) {
            // ១. បិទផ្ទាំង Full Screen បើវាកំពុងបើក
            const fsModal = document.getElementById('fullScreenModal');
            if (fsModal && fsModal.classList.contains('active')) {
                closeFullScreenModalDirect();
                vibratePhone(30); // ញ័រតិចៗប្រាប់ថាបានបិទ
                return;
            }
            
            // ២. បិទផ្ទាំងចាក់ភ្លេង Apple Full Player បើវាកំពុងបើក
            const applePlayer = document.getElementById('appleFullPlayer');
            if (applePlayer && applePlayer.classList.contains('active')) {
                closeAppleFullScreenPlayer();
                vibratePhone(30);
                return;
            }
            
            // ៣. បិទ Modal ផ្សេងៗ (ដូចជាផ្ទាំង Share, ផ្ទាំងកែប្រែបទចម្រៀង)
            const activeModals = document.querySelectorAll('.modal.active');
            if (activeModals.length > 0) {
                // រកមើល Modal ណាដែលកំពុងបង្ហាញខាងលើគេ រួចបិទវា
                const topModal = activeModals[activeModals.length - 1];
                if (topModal.id) {
                    closeModal(topModal.id);
                    vibratePhone(30);
                    return;
                }
            }
            
            // ៤. ថយក្រោយទៅ Home ប្រសិនបើកំពុងស្ថិតនៅក្នុង Album ឬ Playlist
            if (currentFilterType !== 'ALL') {
                goBackToMain();
                vibratePhone(30);
            }
        }
    }, { passive: true });
});
/* =========================================
   ដំណើរការ Reading Progress Bar & Haptic Feedback
========================================= */
document.addEventListener('DOMContentLoaded', () => {
    // 1. បង្កើត និងបញ្ចូល Progress Bar ទៅក្នុង Full Screen Modal
    const fsModal = document.getElementById('fullScreenModal');
    if (fsModal) {
        const progressContainer = document.createElement('div');
        progressContainer.className = 'reading-progress-container';
        progressContainer.innerHTML = '<div class="reading-progress-bar" id="lyricProgressBar"></div>';
        fsModal.appendChild(progressContainer);
    }

    // 2. ចាប់យកការ Scroll របស់ Lyrics ដើម្បីឱ្យរបាររត់តាម
    const lyricsContainer = document.getElementById('fullScreenLyrics');
    const progressBar = document.getElementById('lyricProgressBar');

    if (lyricsContainer && progressBar) {
        lyricsContainer.addEventListener('scroll', () => {
            // គណនាភាគរយនៃការអូសអានអត្ថបទ
            const scrollTop = lyricsContainer.scrollTop;
            const scrollHeight = lyricsContainer.scrollHeight - lyricsContainer.clientHeight;
            
            if (scrollHeight > 0) {
                const scrollPercent = (scrollTop / scrollHeight) * 100;
                progressBar.style.width = `${scrollPercent}%`;
            } else {
                progressBar.style.width = '0%';
            }
        }, { passive: true });
    }
    
    // 3. បន្ថែម Haptic Feedback (រំញ័រតិចៗ 15ms) ពេលចុចប្តូរ Tab ខាងក្រោម
    const navItems = document.querySelectorAll('.bottom-nav-item');
    navItems.forEach(item => {
        item.addEventListener('click', () => {
            if (typeof vibratePhone === 'function') vibratePhone(15);
        });
    });
});