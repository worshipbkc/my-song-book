function highlightSearchText(text, query) {
    if (!query) return escapeHtml(text);
    const safeText = escapeHtml(text);
    const safeQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${safeQuery})`, 'gi');
    return safeText.replace(regex, '<span class="highlight">$1</span>');
}

// ១. Function សម្អាតតួអក្សរ (លុបវង់ក្រចក សញ្ញាខណ្ឌ និងអក្សរលាក់)
function cleanKhmerChars(text) {
    if (!text) return '';
    return text.normalize('NFC')
               .toLowerCase()
               // លុប ZWSP, ៊, ៉, វង់ក្រចក () [] {} និងសញ្ញាខណ្ឌផ្សេងៗ
               .replace(/[\u200B\u200C\u200D\uFEFF\u17CA\u17C9\(\)\[\]\{\}\<\>\-\_\.\,\"\'\“\”\‘\’]/g, '');
}

// ២. Function សម្រាប់ដំណើរការ Search Dropdown ពេលវាយភ្លាមៗ
function handleSearchInput() {
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    const rawVal = input.value;
    
    // កាត់ពាក្យតាមការដកឃ្លា
    const rawTerms = rawVal.split(/\s+/).filter(t => t.length > 0);
    const searchTerms = rawTerms.map(t => cleanKhmerChars(t));
    
    const dropdown = document.getElementById('searchDropdown');

    if (rawVal.trim().length > 0) clearBtn.style.display = 'flex';
    else clearBtn.style.display = 'none';

    renderSongs(); 

    if (searchTerms.length === 0) { hideSearchDropdown(); return; }

    // 🔴 កំណត់ទិន្នន័យគោលសម្រាប់ស្វែងរក (បើកំពុងបើក Album យកតែបទក្នុង Album នោះមកបង្ហាញ)
    let sourceList = songsList;
    if (currentFilterType === 'ALBUM') {
        sourceList = songsList.filter(s => s.album === currentFilterValue);
    }

    let matches = sourceList.filter(s => {
        const fullText = cleanKhmerChars((s.title || '') + ' ' + (s.artist || ''))
                         .replace(/\s+/g, ''); // លុប Space ចេញពីទិន្នន័យដើម
        return searchTerms.every(term => fullText.includes(term.replace(/\s+/g, '')));
    });

    const exactSearchStr = cleanKhmerChars(rawVal).replace(/\s+/g, '');
    matches.sort((a, b) => {
        const aTitle = cleanKhmerChars(a.title).replace(/\s+/g, '');
        const bTitle = cleanKhmerChars(b.title).replace(/\s+/g, '');
        
        if (aTitle === exactSearchStr && bTitle !== exactSearchStr) return -1;
        if (bTitle === exactSearchStr && aTitle !== exactSearchStr) return 1;
        if (aTitle.startsWith(exactSearchStr) && !bTitle.startsWith(exactSearchStr)) return -1;
        if (bTitle.startsWith(exactSearchStr) && !aTitle.startsWith(exactSearchStr)) return 1;
        return 0;
    });

    matches = matches.slice(0, 15); 

    if (matches.length > 0) {
        dropdown.innerHTML = matches.map(s => `
            <div class="search-dropdown-item" onclick="selectSearchDropdownItem('${escapeHtml(s.id)}')">
                <div>
                    <div class="search-dropdown-title">${escapeHtml(s.title)}</div>
                    <div class="search-dropdown-artist">🎤 ${escapeHtml(s.artist || 'មិនស្គាល់')}</div>
                </div>
                <i class="fa-solid fa-chevron-right" style="font-size: 0.7rem; color: var(--text-muted);"></i>
            </div>
        `).join('');
        dropdown.style.display = 'block';
    } else {
        dropdown.innerHTML = '<div class="search-dropdown-item" style="color:var(--text-muted);">រកមិនឃើញចម្រៀងឡើយ</div>';
        dropdown.style.display = 'block';
    }
}

// ៣. Function សម្រាប់ Update Grid ខាងក្រោម
function renderSongs() {
    const rawVal = document.getElementById('searchInput').value;
    const rawTerms = rawVal.split(/\s+/).filter(t => t.length > 0);
    const searchTerms = rawTerms.map(t => cleanKhmerChars(t));
    
    let filtered = [];
    
    if (currentFilterType === 'PLAYLIST') {
        const pList = playlists[currentFilterValue] || [];
        filtered = pList.map(id => songsList.find(s => s.id === id)).filter(s => s);
    } else if (currentFilterType === 'SETLIST') {
        const pList = globalSetlists[currentFilterValue] || [];
        filtered = pList.map(id => songsList.find(s => s.id === id)).filter(s => s);
    } else if (currentFilterType === 'CHRISTMAS') {
        filtered = songsList.filter(isChristmasSong);
    } else if (currentFilterType === 'RECENT') {
        filtered = [...songsList].sort((a, b) => {
            return compareSongsByCreatedAtDescending(a, b);
        });
    } else if (currentFilterType === 'HISTORY') { 
        const historyIds = readStoredJson('recent_history', [], isStoredStringArray);
        filtered = historyIds.map(id => songsList.find(s => s.id === id)).filter(s => s);
    } else {
        filtered = [...songsList];
    }

    currentFilteredSongs = filtered.filter(song => {
        const safeTitle = cleanKhmerChars(song.title || '');
        const safeArtist = cleanKhmerChars(song.artist || '');
        const safeAlbum = cleanKhmerChars(song.album || '');
        const safeKey = cleanKhmerChars(song.songKey || '');
        
        const fullString = `${safeTitle}${safeArtist}${safeAlbum}${safeKey}`.replace(/\s+/g, '');
        
        const matchSearch = searchTerms.every(term => fullString.includes(term.replace(/\s+/g, '')));

        let matchFilter = true;
        if (currentFilterType === 'ALBUM') matchFilter = song.album === currentFilterValue;
        else if (currentFilterType === 'CHRISTMAS') matchFilter = isChristmasSong(song);
        
        return matchSearch && matchFilter;
    });

    if (searchTerms.length > 0) {
        const exactSearchStr = cleanKhmerChars(rawVal).replace(/\s+/g, '');
        currentFilteredSongs.sort((a, b) => {
            const aTitle = cleanKhmerChars(a.title).replace(/\s+/g, '');
            const bTitle = cleanKhmerChars(b.title).replace(/\s+/g, '');
            
            if (aTitle === exactSearchStr && bTitle !== exactSearchStr) return -1;
            if (bTitle === exactSearchStr && aTitle !== exactSearchStr) return 1;
            if (aTitle.startsWith(exactSearchStr) && !bTitle.startsWith(exactSearchStr)) return -1;
            if (bTitle.startsWith(exactSearchStr) && !aTitle.startsWith(exactSearchStr)) return 1;
            return 0;
        });
    }

    displayedItemCount = 20;
    
    const dragInfo = document.getElementById('playlistDragInfo');
    const shareBtn = document.getElementById('sharePlaylistBtn');

    if (currentFilterType === 'PLAYLIST' && currentFilterValue !== 'Favorite') {
        if (dragInfo) dragInfo.style.display = 'block';
        if (shareBtn) shareBtn.style.display = 'inline-flex'; 
    } else if (currentFilterType === 'SETLIST') {
        if (dragInfo) dragInfo.style.display = isEditor ? 'block' : 'none'; 
        if (shareBtn) shareBtn.style.display = 'inline-flex'; 
    } else {
        if (dragInfo) dragInfo.style.display = 'none';
        if (shareBtn) shareBtn.style.display = 'none';
    }
    const searchBtn = document.getElementById('searchSongBtn');

   // ថែមលក្ខខណ្ឌ currentFilterType === 'SETLIST' បញ្ចូល
    if (currentFilterType === 'PLAYLIST' || currentFilterType === 'SETLIST') {
        // លាក់ប៊ូតុងពេលចូល Playlist, Favorite ឬ Setlist
        if (searchBtn) searchBtn.style.display = 'none';
    } else {
        // បង្ហាញប៊ូតុងវិញពេលនៅទំព័រផ្សេងៗ (ឧ. Home, Songs, Albums)
        if (searchBtn) searchBtn.style.display = 'inline-block';
    }


    renderSongsListOnly();
    if (songsList.length > 0) updateTotalSongCount();
}


function clearSearchInput() {
    const input = document.getElementById('searchInput');
    const clearBtn = document.getElementById('clearSearchBtn');
    input.value = ''; clearBtn.style.display = 'none';
    hideSearchDropdown(); renderSongs(); input.focus();
}

function hideSearchDropdown() { const dropdown = document.getElementById('searchDropdown'); if (dropdown) dropdown.style.display = 'none'; }

function selectSearchDropdownItem(songId) { 
    const song = songsList.find(s => s.id === songId);
    if (song) {
        const searchInput = document.getElementById('searchInput');
        
        // ១. បញ្ចូលចំណងជើងទៅក្នុងប្រអប់ Search
        searchInput.value = song.title;
        
        // ២. បង្ហាញប៊ូតុងលុប (ខ្វែង)
        document.getElementById('clearSearchBtn').style.display = 'flex';
        
        // ៣. ទាញទិន្នន័យបង្ហាញតែបទដែលបានជ្រើសរើសនៅ Grid ខាងក្រោម
        renderSongs();
        
        // ៤. បង្ខំឱ្យបិទផ្ទាំងបញ្ជី Dropdown កុំឱ្យបាំងអេក្រង់
        hideSearchDropdown();
        
        // ៥. ទម្លាក់ក្តារចុច (Keyboard) ទៅវិញដោយស្វ័យប្រវត្តិ
        searchInput.blur();
    }
}

function resetFilters(shouldRender = true) {
    document.getElementById('searchInput').value = '';
    document.getElementById('clearSearchBtn').style.display = 'none';

    currentFilterType = 'ALL'; currentFilterValue = 'ALL';
    document.getElementById('sectionTitleText').innerText = "បទចម្រៀងទាំងអស់";
    document.getElementById('currentAlbumSubtitle').innerHTML = `Khmer Christian Worship Songs`;
    toggleFilterUI(false);
    if (shouldRender) renderSongs();
}

function filterByAlbum(albumName) {
    document.getElementById('searchInput').value = '';
    document.getElementById('clearSearchBtn').style.display = 'none';

    currentFilterType = 'ALBUM'; currentFilterValue = albumName; switchTab('songs', 'albums');
    document.getElementById('sectionTitleText').innerHTML = escapeHtml(albumName);
    document.getElementById('currentAlbumSubtitle').innerHTML = '';
    toggleFilterUI(true);
    renderSongs();
}

function filterBySetlist(weekName) {
    document.getElementById('searchInput').value = '';
    document.getElementById('clearSearchBtn').style.display = 'none';

    currentFilterType = 'SETLIST'; currentFilterValue = weekName; switchTab('songs', 'home');
    document.getElementById('sectionTitleText').innerHTML = '📅 ' + escapeHtml(weekName);
    document.getElementById('currentAlbumSubtitle').innerHTML = 'Public Setlist';
    toggleFilterUI(true);
    renderSongs();
}

function filterByPlaylist(playlistName) {
    document.getElementById('searchInput').value = '';
    document.getElementById('clearSearchBtn').style.display = 'none';

    currentFilterType = 'PLAYLIST'; currentFilterValue = playlistName;
    const returnTab = songsReturnTab || (playlistName === 'Favorite' ? 'home' : 'playlists');
    switchTab('songs', returnTab);
    const icon = playlistName === 'Favorite' ? '❤️ ' : '';
    document.getElementById('sectionTitleText').innerHTML = icon + escapeHtml(playlistName);
    document.getElementById('currentAlbumSubtitle').innerHTML = '';
    toggleFilterUI(true);
    renderSongs();
}

function handleHomeSearch() {
    const input = document.getElementById('homeSearchInput');
    const clearBtn = document.getElementById('clearHomeSearchBtn');
    const dropdown = document.getElementById('homeSearchDropdown');
    const rawVal = input.value;
    
    if (rawVal.trim().length > 0) clearBtn.style.display = 'flex';
    else clearBtn.style.display = 'none';

    const rawTerms = rawVal.split(/\s+/).filter(t => t.length > 0);
    const searchTerms = rawTerms.map(t => cleanKhmerChars(t));

    if (searchTerms.length === 0) {
        renderRecentSearches(dropdown);
        return;
    }

    let matches = songsList.filter(s => {
        const searchableText = homeSearchScope === 'all'
            ? `${s.title || ''} ${s.artist || ''} ${s.album || ''}`
            : homeSearchScope === 'songs'
                ? s.title || ''
                : homeSearchScope === 'artists'
                    ? s.artist || ''
                    : s.album || '';
        const normalizedText = cleanKhmerChars(searchableText).replace(/\s+/g, '');
        return searchTerms.every(term => normalizedText.includes(term.replace(/\s+/g, '')));
    });

    matches = matches.slice(0, 15); 

    if (matches.length > 0) {
        dropdown.innerHTML = matches.map(s => `
            <div class="search-dropdown-item" role="button" tabindex="0" onclick="recordRecentSearch(document.getElementById('homeSearchInput').value); openFullScreenModal('${escapeHtml(s.id)}'); clearHomeSearch();" onkeydown="if(event.key === 'Enter') this.click()">
                <div style="display:flex; align-items:center; gap: 10px;">
                    <div style="width:35px; height:35px; border-radius:8px; overflow:hidden; background:var(--bg); flex-shrink:0;">
                        ${safeImageUrl(s.imageUrl) ? `<img src="${escapeHtml(safeImageUrl(s.imageUrl))}" style="width:100%; height:100%; object-fit:cover;">` : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; background:var(--primary); color:white;"><i class="fa-solid fa-music"></i></div>`}
                    </div>
                    <div>
                        <div class="search-dropdown-title">${escapeHtml(s.title)}</div>
                        <div class="search-dropdown-artist">🎤 ${escapeHtml(s.artist || 'មិនស្គាល់')}</div>
                    </div>
                </div>
                <i class="fa-solid fa-play" style="font-size: 0.9rem; color: var(--primary);"></i>
            </div>
        `).join('');
        dropdown.style.display = 'block';
    } else {
        dropdown.innerHTML = '<div class="search-dropdown-item" style="color:var(--text-muted); justify-content:center;">រកមិនឃើញចម្រៀងឡើយ</div>';
        dropdown.style.display = 'block';
    }

}

function setHomeSearchScope(scope) {
    if (!['all', 'songs', 'artists', 'albums'].includes(scope)) return;
    homeSearchScope = scope;
    handleHomeSearch();
}

function handleHomeSearchKey(event) {
    const dropdown = document.getElementById('homeSearchDropdown');
    const items = dropdown
        ? Array.from(dropdown.querySelectorAll('.search-dropdown-item'))
        : [];

    if (event.key === 'Escape') {
        event.preventDefault();
        clearHomeSearch();
        event.currentTarget.focus();
        return;
    }

    if (['ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault();
        if (items.length === 0) return;
        const activeIndex = items.indexOf(document.activeElement);
        const direction = event.key === 'ArrowDown' ? 1 : -1;
        const nextIndex = activeIndex === -1
            ? (direction === 1 ? 0 : items.length - 1)
            : (activeIndex + direction + items.length) % items.length;
        items[nextIndex].focus();
        return;
    }

    if (event.key === 'Enter') {
        event.preventDefault();
        const query = event.currentTarget.value.trim();
        if (!query) return;
        recordRecentSearch(query);
        currentFilterType = 'ALL';
        currentFilterValue = 'ALL';
        switchTab('songs', 'home');
        const searchInput = document.getElementById('searchInput');
        if (searchInput) {
            searchInput.value = query;
            renderSongs();
        }
    }
}

function getRecentSearches() {
    return readStoredJson('recent_searches', [], isStoredStringArray).slice(0, 5);
}

function recordRecentSearch(query) {
    const normalized = query.trim();
    if (!normalized) return;
    const searches = getRecentSearches().filter(item => item !== normalized);
    searches.unshift(normalized);
    writeStoredJson('recent_searches', searches.slice(0, 5));
}

function renderRecentSearches(dropdown) {
    const searches = getRecentSearches();
    if (!dropdown) return;
    if (searches.length === 0) {
        dropdown.style.display = 'none';
        return;
    }
    dropdown.innerHTML = `<div class="search-recent-header"><span>ស្វែងរកថ្មីៗ</span><button type="button" onclick="clearRecentSearches()">លុប</button></div>` +
        searches.map(query => `<button type="button" class="search-dropdown-item search-recent-item" data-search-query="${escapeHtml(query)}" onclick="selectRecentSearch(this.dataset.searchQuery)"><i class="fa-solid fa-clock-rotate-left"></i><span>${escapeHtml(query)}</span></button>`).join('');
    dropdown.style.display = 'block';
}

function selectRecentSearch(query) {
    const input = document.getElementById('homeSearchInput');
    if (!input) return;
    input.value = query;
    handleHomeSearch();
    input.focus();
}

function clearRecentSearches() {
    localStorage.removeItem('recent_searches');
    const dropdown = document.getElementById('homeSearchDropdown');
    if (dropdown) dropdown.style.display = 'none';
}

function clearHomeSearch() {
    document.getElementById('homeSearchInput').value = '';
    document.getElementById('clearHomeSearchBtn').style.display = 'none';
    document.getElementById('homeSearchDropdown').style.display = 'none';
}
