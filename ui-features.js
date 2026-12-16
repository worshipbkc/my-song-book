// --- ផ្នែក Share និង Export PDF/Image ---
let pendingSharePlaylistName = "";
let currentShareMode = "musician"; 
let modernNotifViewportListenersAttached = false;

function syncModernNotifViewport() {
    const screen = document.getElementById('modernNotifScreen');
    if (!screen || screen.style.display === 'none') return;

    const viewport = window.visualViewport;
    const viewportHeight = viewport ? viewport.height : window.innerHeight;
    const viewportTop = viewport ? viewport.offsetTop : 0;
    const messageInput = document.getElementById('modAdminMsgInput');
    const screenHeight = window.screen ? window.screen.height : window.innerHeight;

    screen.style.setProperty('--modern-notif-viewport-height', `${viewportHeight}px`);
    screen.style.setProperty('--modern-notif-viewport-top', `${viewportTop}px`);
    screen.classList.toggle(
        'keyboard-open',
        Boolean(messageInput && document.activeElement === messageInput && viewportHeight < screenHeight * 0.78)
    );
}

function setupModernNotifViewport() {
    if (!modernNotifViewportListenersAttached) {
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', syncModernNotifViewport);
            window.visualViewport.addEventListener('scroll', syncModernNotifViewport);
        }
        window.addEventListener('resize', syncModernNotifViewport);

        const messageInput = document.getElementById('modAdminMsgInput');
        if (messageInput) {
            messageInput.addEventListener('focus', () => {
                syncModernNotifViewport();
                setTimeout(syncModernNotifViewport, 250);
                setTimeout(syncModernNotifViewport, 500);
            });
            messageInput.addEventListener('blur', () => setTimeout(syncModernNotifViewport, 100));
        }

        modernNotifViewportListenersAttached = true;
    }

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

function generateLyricsImage(song, mode, playlistName) {
    return new Promise((resolve) => {
        try {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            const isDark = (mode === 'dark');
            const isTwoCol = (mode === 'twocol');
            const hideChords = (mode === 'singer');
            
            const bgColor = isDark ? '#0f172a' : '#ffffff';
            const titleColor = isDark ? '#3b82f6' : '#2563eb';
            const textColor = isDark ? '#f8fafc' : '#0f172a';
            const metaColor = isDark ? '#94a3b8' : '#64748b';
            const chordColor = isDark ? '#f87171' : '#ef4444';
            
            // 🔴 កំណត់ទំហំស្តង់ដារ A4 (មាត្រដ្ឋាន 1 : 1.414) ក្នុងកម្រិតច្បាស់ (1080p Base)
            // A4 បញ្ឈរ (Portrait) = 1080 x 1527 | A4 ផ្តេក (Landscape) = 1527 x 1080
            let width = isTwoCol ? 1527 : 1080; 
            let minHeight = isTwoCol ? 1080 : 1527; 
            
            const lines = (song.lyrics || '').split('\n');
            let totalLines = 0;
            let maxBodyWidth = 0;
            
            lines.forEach(line => {
                if (line.trim() === '') {
                    totalLines += 0.5;
                    return;
                }

                totalLines += 1;
                const isHeader = /^(Intro|I\.|II\.|III\.|IV\.|V\.|Pre|R1\.|R2\.|Chorus|Bridge|Instr\.)/i.test(line.trim());
                const lyricFont = isHeader
                    ? 'bold 28px "Kantumruy Pro", sans-serif'
                    : '26px "Kantumruy Pro", sans-serif';
                const parts = line.split(/(\[.*?\])/g);
                let lineWidth = 0;
                let chordRight = 0;

                for (let i = 0; i < parts.length; i++) {
                    const part = parts[i];
                    if (part.startsWith('[')) {
                        if (!hideChords) {
                            ctx.font = 'bold 24px Arial, sans-serif';
                            chordRight = Math.max(chordRight, lineWidth + ctx.measureText(part.replace(/[\[\]]/g, '')).width);
                        }
                        ctx.font = lyricFont;
                        lineWidth += ctx.measureText(parts[i + 1] || '\u00a0\u00a0').width;
                        i++;
                    } else if (part) {
                        ctx.font = lyricFont;
                        lineWidth += ctx.measureText(part).width;
                    }
                }

                maxBodyWidth = Math.max(maxBodyWidth, lineWidth, chordRight);
            });
            
            const linesPerCol = isTwoCol
                ? Math.max(1, Math.ceil(totalLines / 2))
                : Math.max(1, totalLines);
            const baseLineHeight = 55;
            const baseContentHeight = linesPerCol * baseLineHeight;
            const songTitle = song.title || 'គ្មានចំណងជើង';
            const printKey = (song.songKey || 'C').split(/[\s,/-]+/)[0].trim();
            const songMeta = `🎤 ${song.artist || 'មិនស្គាល់'}   |   🎼 Key: ${printKey}`;

            ctx.font = 'bold 36px "Kantumruy Pro", sans-serif';
            let maxHeaderWidth = ctx.measureText(songTitle).width;
            ctx.font = '24px "Kantumruy Pro", sans-serif';
            maxHeaderWidth = Math.max(maxHeaderWidth, ctx.measureText(songMeta).width);
            if (playlistName) {
                ctx.font = 'bold 18px "Kantumruy Pro", sans-serif';
                maxHeaderWidth = Math.max(maxHeaderWidth, ctx.measureText(`📅 Playlist: ${playlistName}  |  App ចម្រៀងសរសើរដំកើងព្រះ`).width);
            }

            const bodyWidth = isTwoCol ? width / 2 - 100 : width - 120;
            const verticalScale = (minHeight - 120) / (220 + baseContentHeight);
            const bodyWidthScale = bodyWidth / Math.max(maxBodyWidth, 1);
            const headerWidthScale = (width - 120) / Math.max(maxHeaderWidth, 1);
            const fontScale = Math.min(1.8, verticalScale, bodyWidthScale, headerWidthScale);
            const lineHeight = baseLineHeight * fontScale;
            const startY = 220 * fontScale;
            const height = minHeight;
            
            canvas.width = width;
            canvas.height = height; 
            
            ctx.fillStyle = bgColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // របារចំណងជើង Playlist ខាងលើ
            if (playlistName) {
                ctx.fillStyle = isDark ? '#1e293b' : '#f1f5f9';
                ctx.fillRect(0, 0, canvas.width, 40 * fontScale);
                ctx.fillStyle = metaColor;
                ctx.font = `bold ${18 * fontScale}px "Kantumruy Pro", sans-serif`;
                ctx.textAlign = 'center';
                ctx.fillText(`📅 Playlist: ${playlistName}  |  App ចម្រៀងសរសើរដំកើងព្រះ`, width/2, 26 * fontScale);
                ctx.textAlign = 'left'; 
            }
            
            // ចំណងជើងបទចម្រៀង
            ctx.fillStyle = titleColor;
            ctx.font = `bold ${36 * fontScale}px "Kantumruy Pro", sans-serif`;
            ctx.fillText(songTitle, 60, 100 * fontScale);
            
            // ព័ត៌មានអ្នកចម្រៀង និង Key
            ctx.fillStyle = metaColor;
            ctx.font = `${24 * fontScale}px "Kantumruy Pro", sans-serif`;
            ctx.fillText(songMeta, 60, 140 * fontScale);
            
            // បន្ទាត់គូសខណ្ឌ
            ctx.strokeStyle = isDark ? '#334155' : '#d4d8e5';
            ctx.lineWidth = 2 * fontScale;
            ctx.beginPath();
            ctx.moveTo(60, 160 * fontScale);
            ctx.lineTo(width - 60, 160 * fontScale);
            ctx.stroke();
            
            // ការកំណត់ជួរឈរ (Columns)
            let col1X = 60;
            let col2X = isTwoCol ? (width / 2) + 40 : 650; 
            let currentY = startY;
            let currentLineCount = 0;
            let isSecondCol = false;
            
            lines.forEach(line => {
                const trimmed = line.trim();
                
                if (isTwoCol && !isSecondCol && currentLineCount >= linesPerCol) {
                    isSecondCol = true;
                    currentY = startY;
                }
                
                let currentX = isSecondCol ? col2X : col1X;
                
                if (trimmed === '') {
                    currentY += 25 * fontScale;
                    currentLineCount += 0.5;
                } else {
                    let isHeader = /^(Intro|I\.|II\.|III\.|IV\.|V\.|Pre|R1\.|R2\.|Chorus|Bridge|Instr\.)/i.test(trimmed);
                    const parts = line.split(/(\[.*?\])/g);

                    for (let i = 0; i < parts.length; i++) {
                        const part = parts[i];
                        if (part.startsWith('[')) {
                            const rawChord = part.replace(/[\[\]]/g, '');
                            const currentStep = (typeof currentTransposeStep !== 'undefined') ? currentTransposeStep : 0;
                            const transposedChord = transposeSingleChord(rawChord, currentStep);
                            const nextText = parts[i + 1] || '\u00a0\u00a0';

                            if (!hideChords) {
                                ctx.fillStyle = chordColor;
                                ctx.font = `bold ${24 * fontScale}px Arial, sans-serif`;
                                ctx.fillText(transposedChord, currentX, currentY - 30 * fontScale);
                            }

                            ctx.fillStyle = isHeader ? titleColor : textColor;
                            ctx.font = isHeader
                                ? `bold ${28 * fontScale}px "Kantumruy Pro", sans-serif`
                                : `${26 * fontScale}px "Kantumruy Pro", sans-serif`;
                            ctx.fillText(nextText, currentX, currentY);
                            currentX += ctx.measureText(nextText).width;
                            i++;
                        } else {
                            if (part) {
                                ctx.fillStyle = isHeader ? titleColor : textColor;
                                ctx.font = isHeader
                                    ? `bold ${28 * fontScale}px "Kantumruy Pro", sans-serif`
                                    : `${26 * fontScale}px "Kantumruy Pro", sans-serif`;
                                ctx.fillText(part, currentX, currentY);
                                currentX += ctx.measureText(part).width;
                            }
                        }
                    }
                    currentY += lineHeight;
                    currentLineCount += 1;
                }
            });
            
            resolve(canvas.toDataURL('image/jpeg', 0.9));
        } catch (e) {
            console.error("Canvas Error:", e);
            resolve(null);
        }
    });
}

function processExistingImage(imageUrl, mode, playlistName, songData) {
    return new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            
            const isDark = (mode === 'dark');
            const bgColor = isDark ? '#0f172a' : '#ffffff';
            const metaColor = isDark ? '#94a3b8' : '#64748b';
            
            // កំណត់ចន្លោះខាងលើ៖ បើមាន Playlist ទុក 50px សម្រាប់របារឈ្មោះ បើគ្មានទុក 0
            const topOffset = playlistName ? 50 : 0;
            
            canvas.width = img.width;
            canvas.height = img.height + topOffset;
            
            ctx.fillStyle = bgColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // គូររូបភាពចូល ដោយរំកិលចុះក្រោមតាមទំហំ topOffset
            if (isDark) {
                ctx.filter = 'invert(1) hue-rotate(180deg)';
                ctx.drawImage(img, 0, topOffset);
                ctx.filter = 'none'; 
            } else {
                ctx.drawImage(img, 0, topOffset);
            }
            
            // គូរតែរបារបង្ហាញឈ្មោះ Playlist ខាងលើគេ (ប្រសិនបើមានបញ្ជូនមក)
            if (playlistName) {
                ctx.fillStyle = isDark ? '#1e293b' : '#f1f5f9';
                ctx.fillRect(0, 0, canvas.width, 50);
                ctx.fillStyle = metaColor;
                ctx.font = 'bold 22px "Kantumruy Pro", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(`📅 Playlist: ${playlistName}  |  App ចម្រៀងសរសើរដំកើងព្រះ`, canvas.width/2, 32);
                ctx.textAlign = 'left';
            }
            
            // លុបកូដគូរចំណងជើងបទចម្រៀងចេញ ដើម្បីកុំឱ្យជាន់គ្នានឹងរូបភាពដែលមានស្រាប់
            
            resolve(canvas.toDataURL('image/jpeg', 0.9));
        };
        img.onerror = () => resolve(imageUrl); 
        
        if (imageUrl.startsWith('data:image')) img.src = imageUrl;
        else img.src = imageUrl + '?' + new Date().getTime(); 
    });
}

async function getSongBlobOrDataUrl(song, playlistName) {
    if (song.lyrics && (!song.imageUrl || song.imageUrl.length < 10)) {
        return await generateLyricsImage(song, currentShareMode, playlistName);
    } else if (song.imageUrl) {
        return await processExistingImage(song.imageUrl, currentShareMode, playlistName, song);
    }
    return null;
}

async function downloadSongAction(songId) {
    const song = songsList.find(s => s.id === songId); if (!song) return;
    try {
        showToast('កំពុងរៀបចំទាញយក...', 'info');
        const imgData = await getSongBlobOrDataUrl(song, null);
        if(!imgData) { showToast('គ្មានទិន្នន័យសម្រាប់ទាញយកទេ', 'warning'); return; }

        const fileName = `${song.title.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_")}.jpg`;
        if (imgData.startsWith('data:image')) { 
            const a = document.createElement('a'); a.href = imgData; a.download = fileName; document.body.appendChild(a); a.click(); document.body.removeChild(a); 
        } else { 
            const res = await fetch(imgData); const blob = await res.blob(); const blobUrl = window.URL.createObjectURL(blob); const a = document.createElement('a'); a.href = blobUrl; a.download = fileName; document.body.appendChild(a); a.click(); document.body.removeChild(a); window.URL.revokeObjectURL(blobUrl); 
        }
        showToast('ទាញយករួចរាល់', 'success');
    } catch (e) { console.log(e); showToast('បរាជ័យក្នុងការទាញយក', 'error'); }
}

async function shareSongImage(songId) {
    const song = songsList.find(s => s.id === songId); if (!song) return;
    const shareTitle = song.title || 'ចម្រៀងសរសើរដំកើង'; 
    const shareText = `🎵 ${song.title || ''}`;
    try {
        showToast('កំពុងរៀបចំទិន្នន័យ...', 'info');
        const imgData = await getSongBlobOrDataUrl(song, null);
        if (!imgData) { showToast('មិនមានរូបភាពទេ', 'warning'); return; }

        let fileObj = null;
        if (imgData.startsWith('data:image')) {
            const arr = imgData.split(','); 
            const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'image/jpeg'; 
            const bstr = atob(arr[1]); let n = bstr.length; const u8arr = new Uint8Array(n); 
            while (n--) u8arr[n] = bstr.charCodeAt(n);
            fileObj = new File([new Blob([u8arr], { type: mime })], `${shareTitle.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_")}.jpg`, { type: mime });
        } else { 
            const res = await fetch(imgData); const blob = await res.blob(); 
            fileObj = new File([blob], `${shareTitle.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_")}.jpg`, { type: blob.type || 'image/jpeg' }); 
        }
        
        if (navigator.canShare && fileObj && navigator.canShare({ files: [fileObj] })) {
            await navigator.share({ title: shareTitle, text: shareText, files: [fileObj] });
        } else if (navigator.share) {
            await navigator.share({ title: shareTitle, text: shareText, url: imgData.startsWith('http') ? imgData : undefined });
        } else {
            downloadSongAction(songId);
            showToast('បាន Save ចូលទូរស័ព្ទជំនួសការ Share', 'info');
        }
    } catch (err) { console.error(err); showToast('មានបញ្ហាក្នុងការ Share', 'error'); }
}

async function sharePlaylistAsPDF(playlistName) {
    let songIds = currentFilterType === 'SETLIST' ? globalSetlists[playlistName] : playlists[playlistName];
    if (!songIds || songIds.length === 0) return;

    showToast('កំពុងបង្កើត PDF សូមរង់ចាំបន្តិច...', 'info');

    try {
        const { jsPDF } = window.jspdf;
        const doc = new jsPDF({ unit: 'px' }); 
        doc.deletePage(1); 
        doc.setDisplayMode('fullpage', 'single');
        
        let hasImages = false;

        for (let i = 0; i < songIds.length; i++) {
            const song = songsList.find(s => s.id === songIds[i]);
            if (!song) continue;

            const urlToUse = await getSongBlobOrDataUrl(song, playlistName);
            if (!urlToUse) continue;

            const imgData = await getCleanBase64ForPDF(urlToUse);
            if (!imgData) continue;

            const imgProps = doc.getImageProperties(imgData);
            const orientation = imgProps.width > imgProps.height ? 'l' : 'p';
            const format = [imgProps.width, imgProps.height];
            
            doc.addPage(format, orientation);
            doc.addImage(imgData, 'JPEG', 0, 0, imgProps.width, imgProps.height);
            hasImages = true;
        }

        if (!hasImages) {
            showToast('មិនមានទិន្នន័យសម្រាប់បង្កើត PDF ទេ', 'warning');
            return;
        }

        const pdfBlob = doc.output('blob');
        const safeName = playlistName.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_");
        const pdfFile = new File([pdfBlob], `${safeName}.pdf`, { type: 'application/pdf' });

        if (navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
            await navigator.share({
                title: `Playlist: ${playlistName}`,
                text: `ចម្រៀងសម្រាប់: ${playlistName}`,
                files: [pdfFile]
            });
        } else {
            const url = URL.createObjectURL(pdfBlob);
            const a = document.createElement('a');
            a.href = url; a.download = `${safeName}.pdf`;
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('បានទាញយកជា PDF', 'success');
        }
    } catch (err) {
        console.error(err);
        showToast('មានបញ្ហាក្នុងការបង្កើត PDF', 'error');
    }
}

function getCleanBase64ForPDF(url) {
    return new Promise((resolve) => {
        if (url.startsWith('data:image')) { resolve(url); return; }
        const img = new Image();
        img.crossOrigin = "Anonymous";
        img.onload = () => {
            const canvas = document.createElement('canvas');
            canvas.width = img.width; canvas.height = img.height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
}

async function sharePlaylistAsImages(playlistName) {
    let songIds = currentFilterType === 'SETLIST' ? globalSetlists[playlistName] : playlists[playlistName];
    if (!songIds || songIds.length === 0) return;

    showToast('កំពុងរៀបចំរូបភាព...', 'info');
    
    let filesToShare = [];
    for (let i = 0; i < songIds.length; i++) {
        const song = songsList.find(s => s.id === songIds[i]);
        if (!song) continue;

        const safeTitle = song.title ? song.title.replace(/[^a-zA-Z0-9\u1780-\u17FF]/g, "_") : 'Song';
        const fileName = `${i + 1}_${safeTitle}.jpg`; 

        try {
            let fileObj = null;
            const urlToUse = await getSongBlobOrDataUrl(song, playlistName);
            if (!urlToUse) continue;

            if (urlToUse.startsWith('data:image')) {
                const arr = urlToUse.split(','); 
                const mime = (arr[0].match(/:(.*?);/) || [])[1] || 'image/jpeg'; 
                const bstr = atob(arr[1]); 
                let n = bstr.length; 
                const u8arr = new Uint8Array(n); 
                while (n--) u8arr[n] = bstr.charCodeAt(n);
                fileObj = new File([new Blob([u8arr], { type: mime })], fileName, { type: mime });
            } else {
                const res = await fetch(urlToUse);
                const blob = await res.blob();
                fileObj = new File([blob], fileName, { type: blob.type || 'image/jpeg' });
            }
            if (fileObj) filesToShare.push(fileObj);
        } catch (err) {}
    }

    if (filesToShare.length > 0) {
        if (navigator.canShare && navigator.canShare({ files: filesToShare })) {
            try {
                await navigator.share({
                    title: `Playlist: ${playlistName}`,
                    text: `សូមជូនបទចម្រៀងពី Playlist: ${playlistName}`,
                    files: filesToShare
                });
            } catch (err) {}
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
        showToast('បានផ្ញើសារជូនដំណឹងរួចរាល់', 'success');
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
            <div onclick="openFullScreenModal('${song.id}'); closeModal('notificationModal');" style="background: white; padding: 12px 15px; border-radius: 12px; box-shadow: 0 2px 5px rgba(0,0,0,0.05); display: flex; align-items: center; gap: 12px; cursor: pointer; transition: 0.2s;">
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
        showToast('បានផ្ញើសារជូនដំណឹងរួចរាល់', 'success');
    }).catch((err) => {
        showToast('មិនអាចផ្ញើសារបានទេ៖ ' + err.message, 'error');
    });
}

function openModernNotifScreen() {
    const screen = document.getElementById('modernNotifScreen');
    screen.style.display = 'flex';
    document.body.classList.add('no-scroll');
    document.body.classList.add('modern-notif-open');
    setupModernNotifViewport();
    
    const dot = document.getElementById('navNotifDot');
    if(dot) dot.style.display = 'none';

    switchModernTab('news');
    loadModernAdminMessages();
    renderModernNewSongs();
}

function closeModernNotifScreen() {
    const screen = document.getElementById('modernNotifScreen');
    const messageInput = document.getElementById('modAdminMsgInput');
    if (messageInput && document.activeElement === messageInput) messageInput.blur();
    screen.style.display = 'none';
    screen.classList.remove('keyboard-open');
    screen.style.removeProperty('--modern-notif-viewport-height');
    screen.style.removeProperty('--modern-notif-viewport-top');
    document.body.classList.remove('no-scroll');
    document.body.classList.remove('modern-notif-open');
}

function switchModernTab(tabName) {
    const btnNews = document.getElementById('modTabNews');
    const btnSongs = document.getElementById('modTabSongs');
    const contentNews = document.getElementById('modContentNews');
    const contentSongs = document.getElementById('modContentSongs');
    const messageInput = document.getElementById('modAdminMsgInput');

    if (tabName === 'songs' && messageInput && document.activeElement === messageInput) {
        messageInput.blur();
    }

    if (tabName === 'news') {
        btnNews.style.background = 'var(--primary)';
        btnNews.style.color = 'white';
        btnNews.style.border = 'none';
        btnNews.style.boxShadow = '0 4px 10px rgba(37,99,235,0.2)';
        
        btnSongs.style.background = 'var(--card-bg)';
        btnSongs.style.color = 'var(--text-muted)';
        btnSongs.style.border = '1px solid var(--border)';
        btnSongs.style.boxShadow = 'none';

        contentNews.style.display = 'flex';
        contentSongs.style.display = 'none';
    } else {
        btnSongs.style.background = 'var(--primary)';
        btnSongs.style.color = 'white';
        btnSongs.style.border = 'none';
        btnSongs.style.boxShadow = '0 4px 10px rgba(37,99,235,0.2)';
        
        btnNews.style.background = 'var(--card-bg)';
        btnNews.style.color = 'var(--text-muted)';
        btnNews.style.border = '1px solid var(--border)';
        btnNews.style.boxShadow = 'none';

        contentSongs.style.display = 'flex';
        contentNews.style.display = 'none';
    }
}

function sendModernAdminMessage() {
    const msg = document.getElementById('modAdminMsgInput').value.trim();
    if(!msg) return;
    
    db.collection('messages').add({
        text: msg,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        sender: currentUser ? currentUser.displayName : 'Admin'
    }).then(() => {
        document.getElementById('modAdminMsgInput').value = '';
        showToast('បានផ្ញើសារជូនដំណឹងរួចរាល់', 'success');
    }).catch((err) => {
        showToast('មិនអាចផ្ញើសារបានទេ៖ ' + err.message, 'error');
    });
}

function loadModernAdminMessages() {
    db.collection('messages').orderBy('createdAt', 'desc').limit(30).onSnapshot(snapshot => {
        const container = document.getElementById('modNewsList');
        if(!container) return;
        
        if (snapshot.empty) {
            container.innerHTML = `
                <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; flex: 1; color: var(--text-muted);">
                    <div style="width: 80px; height: 80px; background: var(--card-bg); border-radius: 50%; display: flex; justify-content: center; align-items: center; margin-bottom: 15px; box-shadow: 0 10px 25px rgba(0,0,0,0.05);">
                        <i class="fa-regular fa-bell-slash" style="font-size: 2rem; color: var(--border);"></i>
                    </div>
                    <div style="font-size: 1.1rem; font-weight: 700; color: var(--text);">គ្មានព័ត៌មានទេ</div>
                    <div style="font-size: 0.85rem; margin-top: 5px;">ព័ត៌មានថ្មីៗនឹងបង្ហាញនៅទីនេះ</div>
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
            
            html += `
                <div style="background: var(--card-bg); border-radius: 18px; padding: 18px; display: flex; gap: 15px; align-items: flex-start; box-shadow: 0 4px 15px rgba(0,0,0,0.03); border: 1px solid var(--border);">
                    <div style="background: rgba(37,99,235,0.1); color: var(--primary); width: 45px; height: 45px; border-radius: 14px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.2rem;">
                        <i class="fa-solid fa-bullhorn"></i>
                    </div>
                    <div>
                        <div style="font-size: 0.95rem; color: var(--text); font-weight: 700; margin-bottom: 4px; line-height: 1.4;">${escapeHtml(data.text)}</div>
                        <div style="font-size: 0.75rem; color: var(--text-muted); font-weight: 600;">${dateStr}</div>
                    </div>
                </div>
            `;
        });
        container.innerHTML = html;
    }, error => {
        const container = document.getElementById('modNewsList');
        if(container) {
            container.innerHTML = `
                <div style="display: flex; flex-direction: column; justify-content: center; align-items: center; flex: 1; color: var(--text-muted);">
                    <div style="width: 80px; height: 80px; background: var(--card-bg); border-radius: 50%; display: flex; justify-content: center; align-items: center; margin-bottom: 15px; box-shadow: 0 10px 25px rgba(0,0,0,0.05);">
                        <i class="fa-regular fa-bell-slash" style="font-size: 2rem; color: var(--border);"></i>
                    </div>
                    <div style="font-size: 1.1rem; font-weight: 700; color: var(--text);">គ្មានព័ត៌មានទេ</div>
                </div>`;
        }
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
        if (song.imageUrl && song.imageUrl.length > 10) {
            coverHtml = `<img src="${song.imageUrl}" style="width: 100%; height: 100%; object-fit: cover;" alt="cover">`;
        } else {
            coverHtml = `<i class="fa-solid fa-music"></i>`;
        }

        html += `
            <div onclick="openFullScreenModal('${song.id}'); closeModernNotifScreen();" style="background: var(--card-bg); border-radius: 16px; padding: 12px; display: flex; align-items: center; gap: 15px; box-shadow: 0 4px 12px rgba(0,0,0,0.03); border: 1px solid var(--border); cursor: pointer; transition: transform 0.2s;">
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
    const ptrIndicator = document.getElementById('ptr-indicator');
    const ptrIcon = document.querySelector('.ptr-icon');

    if (!ptrIndicator) return;

    // ចាប់ផ្តើមប៉ះ
    document.addEventListener('touchstart', (e) => {
        // អនុញ្ញាតឱ្យទាញបាន តែពេលអេក្រង់នៅខាងលើគេ (Scroll Top = 0)
        if (window.scrollY === 0) {
            ptrStartY = e.touches[0].screenY;
            isPulling = true;
        }
    }, { passive: true });

    // កំពុងអូសចុះក្រោម
    document.addEventListener('touchmove', (e) => {
        if (!isPulling) return;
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
        const pullDistance = ptrCurrentY - ptrStartY;
        
        // បើទាញចុះក្រោមលើសពី 100px នោះយើងចាត់ទុកថាជាការ Refresh
        if (pullDistance > 100 && window.scrollY === 0) {
            ptrIndicator.classList.add('ptr-loading');
            ptrIndicator.style.top = '15px'; // ទម្លាក់រង្វង់មកនៅចំកណ្តាល
            vibratePhone(30); // ញ័រតិចៗ
            
            // ហៅមុខងារទាញយកទិន្នន័យ (Fetch Data) មកវិញ
            if (typeof fetchAllSongsSilently === 'function') {
                fetchAllSongsSilently();
            }
            
            // បិទរង្វង់វិលវិញក្រោយ ២វិនាទី
            setTimeout(() => {
                ptrIndicator.classList.remove('ptr-loading');
                ptrIndicator.style.top = '-50px';
                showToast('ទិន្នន័យត្រូវបានធ្វើបច្ចុប្បន្នភាព', 'success');
            }, 1500);
            
        } else {
            // បើទាញមិនដល់កំណត់ ឱ្យវាលោតទៅលាក់ខ្លួនវិញ
            ptrIndicator.style.top = '-50px';
        }
        ptrStartY = 0;
        ptrCurrentY = 0;
    });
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