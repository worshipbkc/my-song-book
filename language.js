(function () {
    const khmerToEnglish = {
        'ចម្រៀងសរសើរដំកើងព្រះ': 'Songs of Praise',
        'ចម្រៀងថ្វាយបង្គំជាភាសាខ្មែរ': 'Khmer Christian Songs',
        'ស្វែងរកបទចម្រៀង អ្នកចម្រៀង ឬពាក្យគន្លឹះ...': 'Search songs, artists, or keywords...',
        'ដំឡើងកម្មវិធី': 'Install App',
        'បញ្ជីចម្រៀង': 'Playlist',
        'មើល': 'View',
        'មិនកំពុងចាក់': 'Not Playing',
        'មិនស្គាល់សិល្បករ': 'Unknown Artist',
        'គណនី (Account)': 'Account',
        'គ្រប់គ្រងទិន្នន័យ (Admin) 🔓': 'Library Management (Admin) 🔓',
        'បញ្ចូលបទចម្រៀងថ្មី': 'Add a Song',
        'បញ្ចូលរូបភាពច្រើន (Batch)': 'Batch Add Images',
        'ទាញយកទិន្នន័យ OFFline': 'Offline Downloads',
        'ទាញយកទិន្នន័យ (Offline)': 'Download for Offline',
        'រក្សាទុកប្រើក្រៅបណ្ដាញ': 'Offline access',
        'រក្សាទុកព័ត៌មានបទ និងរូបភាពប៉ុណ្ណោះ (មិនរួមបញ្ចូលសំឡេង)': 'Saves song details and cover images only (audio is not included).',
        'រក្សាទុកព័ត៌មាន និងរូបភាពសម្រាប់ Offline': 'Save song details and images for offline use',
        'ការកំណត់ទូទៅ (Preferences)': 'Preferences',
        'ភាសា': 'Language',
        'អេក្រង់ងងឹត (Dark Mode)': 'Dark Mode',
        'ជម្រះទិន្នន័យ (Clear Cache)': 'Clear Cache',
        'បណ្តាញសង្គម (Connect)': 'Connect',
        'ឆានែល Telegram': 'Telegram Channel',
        'ទំព័រ Facebook': 'Facebook Page',
        'ឆានែល YouTube': 'YouTube Channel',
        'លេខទូរស័ព្ទ': 'Phone',
        'អំពីកម្មវិធី (About)': 'About the App',
        'ចែករំលែកកម្មវិធីនេះ': 'Share this App',
        'ជំនាន់ (Version)': 'Version',
        'ការជូនដំណឹងបទចម្រៀងថ្មី': 'New Song Notifications',
        'ខគម្ពីរប្រចាំថ្ងៃ': 'Verse of the Day',
        'រដូវកាលបុណ្យណូអែល': 'Christmas Season',
        'សេចក្តីស្រឡាញ់នៃព្រះ': "God's Love",
        'ទំនុកតម្កើង': 'Psalms',
        'ស្វែងរកបទចម្រៀង': 'Browse Songs',
        'ស្តាប់ចម្រៀងបុណ្យណូអែល': 'Listen to Christmas Songs',
        'ចម្រៀងបុណ្យណូអែល': 'Christmas Songs',
        '🎄 ចម្រៀងបុណ្យណូអែល': '🎄 Christmas Songs',
        'មើលបទទាំងអស់': 'View All Songs',
        'ជ្រើសរើសបទចម្រៀងសម្រាប់រដូវកាលនេះ': 'Songs for the Season',
        'មិនទាន់រកឃើញបទដែលមានពាក្យ Christmas ឬ ណូអែល ក្នុងចំណងជើង ឬអាល់ប៊ុមទេ។': 'No songs with Christmas or Noel in the title or album yet.',
        'កំពុងទាញយកបទចម្រៀង...': 'Loading songs...',
        'ថ្វាយបង្គំ': 'Worship',
        'បទថ្មីៗ': 'New Releases',
        'បណ្ដុំបទ': 'Collections',
        'សម្រាប់ថ្វាយបង្គំ': 'For Worship',
        'សម្រួលហ្គីតា': 'Guitar Tuner',
        'ឧបករណ៍': 'Tools',
        'បទចូលចិត្ត': 'Favorites',
        'បទរបស់ខ្ញុំ': 'My Songs',
        'កម្មវិធីចម្រៀងថ្វាយបង្គំនៅ': 'Worship at',
        '🔥 កម្មវិធីចម្រៀងថ្វាយបង្គំនៅ': '🔥 Worship at',
        'ក្រុមជំនុំរស្មីវិជ្ជា': 'Rasmey Vichea Church',
        'មើលទាំងអស់': 'View All',
        'ប្រវត្តិស្តាប់ថ្មីៗ': 'Recently Played',
        '✨ ប្រវត្តិស្តាប់ថ្មីៗ': '✨ Recently Played',
        'ថ្វាយបង្គំប្រចាំថ្ងៃ': 'Daily Worship',
        'បទចម្រៀងថ្មីសម្រាប់អ្នករាល់ថ្ងៃ': 'A New Song for You Every Day',
        'ស្វែងរក': 'Browse',
        'កំពុងទាញយក...': 'Loading...',
        'ទំព័រដើម': 'Home',
        'បទចម្រៀង': 'Songs',
        'អាល់ប៊ុម': 'Albums',
        'ការកំណត់': 'Settings',
        'បណ្ដុំចម្រៀង': 'Music Collections',
        'អាល់ប៊ុមចម្រៀង': 'Albums',
        'ជ្រើសរើសអាល់ប៊ុម ដើម្បីមើលបទចម្រៀង': 'Select an album to browse its songs',
        'បទចម្រៀងទាំងអស់': 'All Songs',
        'ស្វែងរកបទចម្រៀង...': 'Search songs...',
        'លុបអក្សរ': 'Clear text',
        'ស្វែងរកដោយសំឡេង': 'Voice search',
        'អូសប័ណ្ណបទចម្រៀងចុះឡើងដើម្បីប្តូរលំដាប់ទីតាំង': 'Drag songs to reorder',
        'បណ្ដុំបទចម្រៀង': 'Playlists',
        'បង្កើតថ្មី': 'Create New',
        'Album ថ្មី': 'New Album',
        'អ្នកមិនទាន់បានចូលប្រព័ន្ធទេ': 'You are not signed in',
        'អ្នកប្រើប្រាស់': 'User',
        'សមាជិក': 'Member',
        'ចាកចេញ (Logout)': 'Sign Out',
        'គ្មានការជូនដំណឹងថ្មីទេ': 'No new notifications',
        'អាល់ប៊ុម៖': 'Album:',
        'ទូទៅ': 'General',
        'មិនស្គាល់': 'Unknown',
        'អនឡាញ': 'Online',
        'បាត់ការតភ្ជាប់ (Offline)': 'Offline',
        'ជម្រះទិន្នន័យរួចរាល់': 'Cache cleared',
        'អ្នកគ្មានសិទ្ធិជា Admin ទេ': 'You do not have admin access',
        'បានចាកចេញ': 'Signed out',
        'ចុចខ្វែងដើម្បីបិទ': 'Tap X to close',
        'បញ្ចូលអត្ថបទទីនេះ...': 'Enter lyrics here...',
        'បោះបង់': 'Cancel',
        'រក្សាទុក': 'Save',
        'ជ្រើសរើស Album *': 'Select an album *',
        'ចំណងជើងបទចម្រៀង *': 'Song Title *',
        'ឈ្មោះអ្នកចម្រៀង': 'Artist',
        'Key ភ្លេង (បើមាន)': 'Song Key (optional)',
        'Key ភ្លេង': 'Song Key',
        'តំណភ្ជាប់វីដេអូ ឬសំឡេង': 'Video or Audio URL',
        'ដាក់ Link បើមាន': 'Enter a link if available',
        'ប្រើរូបភាព': 'Use Image',
        'វាយអត្ថបទ & Chords': 'Enter Lyrics & Chords',
        'ចុចជ្រើសរើស / អូសរូបភាព': 'Click to choose / drag an image',
        'Paste (Ctrl+V) នៅទីនេះ': 'Paste (Ctrl+V) here',
        'ឬដាក់ Image URL ផ្ទាល់': 'Or enter an image URL',
        'បញ្ចូលរូបភាពច្រើនសន្លឹក': 'Add Multiple Images',
        'ជ្រើសរើសរូបភាពច្រើនសន្លឹក *': 'Select multiple images *',
        'បញ្ចូលទាំងអស់': 'Add All',
        'បង្កើត / ជ្រើសរើស Playlist': 'Create / Select a Playlist',
        'ឈ្មោះ Playlist ថ្មី (ផ្ទាល់ខ្លួន)': 'New Playlist Name',
        'ឬបន្ថែមទៅ Playlist ផ្ទាល់ខ្លួន៖': 'Or add to a personal playlist:',
        '👑 សម្រាប់ Admin: ដាក់ចូល Setlist (Public)': '👑 Admin: Add to Public Setlist',
        'បិទ': 'Close',
        'ព័ត៌មានថ្មីៗ': 'Latest Updates',
        'បទចម្រៀងថ្មី': 'New Songs',
        'បទចម្រៀងទើបបញ្ចូលថ្មី': 'Recently Added Songs',
        'ស្តាប់ភ្លេង': 'Play',
        'Share ចម្រៀង': 'Share Song',
        'Save ទុក': 'Save Offline',
        'កែប្រែ (Edit)': 'Edit',
        'លុបចោល': 'Delete',
        'មិនទាន់មានបទ': 'No songs yet',
        'មិនទាន់មានប្រវត្តិស្តាប់ទេ': 'No listening history yet',
        'ស្វែងរកបទថ្មី': 'Find Songs',
        'សូមលេងខ្សែហ្គីតា...': 'Pluck a guitar string...',
        'បើកស្តាប់ (Auto Detect)': 'Start Listening (Auto Detect)',
        'បិទខ័រ': 'Hide Chords',
        'បើកខ័រ': 'Show Chords',
        'ចូលទៅការកំណត់ (Settings)': 'Go to Settings',
        'អត្ថបទចម្រៀង': 'Lyrics',
        'ចែករំលែក': 'Share',
        'ទាញយក': 'Download',
        'ចាក់បទចម្រៀង': 'Play Song',
        'មិនមានបទចម្រៀងទេ': 'No songs available',
        'មិនមានទិន្នន័យ': 'No data available',
        'មិនអាចទាញយកទិន្នន័យបទចម្រៀងបានទេ': 'Could not load songs',
        'កំពុងស្តាប់...': 'Listening...',
        'មិនមានសំឡេងចូលទេ': 'No speech detected',
        'បានរក្សាទុក': 'Saved',
        'បានលុប': 'Deleted',
        'បើក Live Playlist': 'Open Live Playlist',
        'ឬបើក Live Playlist': 'or open Live Playlist',
        'ត្រឡប់ទៅ Playlist': 'Back to Playlists',
        'Live Playlist': 'Live Playlist',
        'បង្កើត Live Playlist': 'Create Live Playlist',
        'ឈ្មោះ Live Playlist': 'Live Playlist name',
        'បញ្ចូលឈ្មោះ Live Playlist': 'Enter a Live Playlist name',
        'បង្កើត': 'Create',
        'បោះបង់': 'Cancel',
        'កំពុងភ្ជាប់...': 'Connecting...',
        'មិនមាន Live Playlist កំពុងដំណើរការទេ': 'There are no active Live Playlists.',
        'កំហុសក្នុងការទាញយក Live Playlist': 'Could not load Live Playlists.',
        'ព្យាយាមម្តងទៀត': 'Try again',
        'ចូលរួម': 'Join',
        'គ្រប់គ្រង': 'Manage',
        'បើក Full Screen': 'Open Full Screen',
        'ត្រឡប់ទៅបញ្ជី Live Playlist': 'Back to Live Playlists',
        'បញ្ចប់ Live Playlist': 'End Live Playlist',
        'តើអ្នកចង់បញ្ចប់ Live Playlist នេះមែនទេ?': 'Are you sure you want to end this Live Playlist?',
        'បន្ទប់ Live នេះបានបញ្ចប់ហើយ': 'This Live room has ended.',
        'Editor កំពុងអនឡាញ': 'Editor is online',
        'Editor មិនអនឡាញទេ': 'Editor is offline',
        'Editor ប្តូររូបភាព ឬបទ ក្រុមភ្លេងនឹងឃើញភ្លាមៗ': 'The band sees image and song changes from the Editor in real time.',
        'បទនេះមិនមានរូបភាពទេ': 'This song has no image.',
        'បន្ថែមបទដើម្បីចាប់ផ្តើម Live': 'Add a song to start Live.',
        'Live Playlist មិនទាន់មានបទទេ': 'This Live Playlist has no songs yet.',
        'មិនអាចបង្ហាញរូបភាពបទបច្ចុប្បន្នបានទេ': 'Could not display the current song image.',
        'ជ្រើសរើសបទសម្រាប់ Live': 'Choose songs for Live',
        'ជម្រើសទី១៖ ជ្រើសពី Playlist ដែលមានស្រាប់': 'Option 1: Choose an existing Playlist',
        'ជម្រើសទី២៖ បន្ថែមបទម្តងមួយពីចម្រៀងទាំងអស់': 'Option 2: Add songs one by one from all songs',
        'ជ្រើសរើស Playlist...': 'Choose a Playlist...',
        'កំពុងទាញយកទិន្នន័យ Playlist និងបទចម្រៀង...': 'Loading Playlists and songs...',
        'មិនទាន់មាន Playlist ផ្ទាល់ខ្លួនទេ': 'No personal Playlists yet.',
        'ការជ្រើស Playlist នឹងជំនួសបទក្នុងបញ្ជី Live បច្ចុប្បន្ន។': 'Choosing a Playlist will replace the current Live queue.',
        'ជ្រើស Playlist និងជំនួសបញ្ជី Live': 'Replace Live queue with Playlist',
        'Playlist នេះគ្មានបទដែលអាចបន្ថែមបានទេ': 'This Playlist has no available songs to add.',
        'Playlist នេះមានបទលើសកំណត់សម្រាប់ Live': 'This Playlist exceeds the Live song limit.',
        'សូមជ្រើសរើស Playlist ដែលមានស្រាប់': 'Please choose an existing Playlist.',
        'Playlist ដែលបានជ្រើសនឹងជំនួសបទក្នុងបញ្ជី Live បច្ចុប្បន្ន។': 'The selected Playlist will replace the current Live queue.',
        'បញ្ជី Live ត្រូវបានជំនួសរួចរាល់': 'Live queue replaced.',
        'មិនអាចជំនួសបញ្ជី Live បានទេ': 'Could not replace the Live queue.',
        'បទមុន': 'Previous song',
        'បទបន្ទាប់': 'Next song',
        'អ្នកកំពុងគ្រប់គ្រង Live Playlist នេះ': 'You are managing this Live Playlist',
        'បទបច្ចុប្បន្ន': 'Current song',
        'បញ្ជីបទ': 'Queue',
        'មិនទាន់មានបទក្នុងបញ្ជីទេ': 'There are no songs in the queue yet.',
        'មិនមានបទដែលត្រូវគ្នាទេ': 'No matching songs found.',
        'ស្វែងរកបទដើម្បីបន្ថែម': 'Search for songs to add',
        'ជ្រើសរើសជាបទបច្ចុប្បន្ន': 'Set as current song',
        'ដកបទចេញពីបញ្ជី': 'Remove from queue',
        'ផ្លាស់ទីឡើង': 'Move up',
        'ផ្លាស់ទីចុះ': 'Move down',
        'សូមបញ្ចូលឈ្មោះ Playlist': 'Please enter a playlist name.',
        'ឈ្មោះ Playlist វែងពេក': 'Playlist name is too long.',
        'មិនអាចបង្កើត Live Playlist បានទេ': 'Could not create the Live Playlist.',
        'មិនអាចកែប្រែ Live Playlist បានទេ': 'Could not update the Live Playlist.',
        'មិនអាចបញ្ចប់ Live Playlist បានទេ': 'Could not end the Live Playlist.',
        'មិនអាចធ្វើបច្ចុប្បន្នភាពស្ថានភាព Live Playlist បានទេ': 'Could not update Live Playlist presence.',
        'បង្កើត Live Playlist រួចរាល់': 'Live Playlist created.',
        'បទត្រូវបានបន្ថែម': 'Song added.',
        'Live Playlist នេះមានបទច្រើនពេកហើយ': 'This Live Playlist has reached its song limit.',
        'អ្នកគ្មានសិទ្ធិជា Editor ទេ': 'You do not have Editor permission.'
    };

    const englishToKhmer = Object.fromEntries(
        Object.entries(khmerToEnglish).map(([khmer, english]) => [english, khmer])
    );
    englishToKhmer['Khmer Christian Worship Songs'] = 'ចម្រៀងថ្វាយបង្គំជាភាសាខ្មែរ';
    englishToKhmer['Login Email'] = 'ចូលដោយអ៊ីមែល';
    englishToKhmer['Share Song'] = 'ចែករំលែកបទចម្រៀង';
    englishToKhmer['Save Offline'] = 'រក្សាទុកសម្រាប់ប្រើពេលគ្មានអ៊ីនធឺណិត';
    englishToKhmer['Edit'] = 'កែប្រែ';
    const khmerDisplayOverrides = {
        'Share ចម្រៀង': 'ចែករំលែកបទចម្រៀង',
        'Save ទុក': 'រក្សាទុកពេលគ្មានអ៊ីនធឺណិត',
        'កែប្រែ (Edit)': 'កែប្រែ',
        'គណនី (Account)': 'គណនី',
        'ទាញយកទិន្នន័យ OFFline': 'ទាញយកទិន្នន័យក្រៅបណ្ដាញ',
        'ទាញយកទិន្នន័យ (Offline)': 'ទាញយកសម្រាប់ប្រើពេលគ្មានអ៊ីនធឺណិត',
        'ការកំណត់ទូទៅ (Preferences)': 'ការកំណត់ទូទៅ',
        'អេក្រង់ងងឹត (Dark Mode)': 'របៀបងងឹត',
        'ជម្រះទិន្នន័យ (Clear Cache)': 'សម្អាតឃ្លាំងសម្ងាត់',
        'បណ្តាញសង្គម (Connect)': 'ទំនាក់ទំនង',
        'អំពីកម្មវិធី (About)': 'អំពីកម្មវិធី',
        'ជំនាន់ (Version)': 'កំណែ'
    };
    const originalText = new WeakMap();
    const renderedText = new WeakMap();
    const originalAttributes = new WeakMap();
    const renderedAttributes = new WeakMap();
    let language = localStorage.getItem('app_language') === 'en' ? 'en' : 'km';

    function translatedValue(original) {
        const key = original.trim();
        let translated = language === 'en'
            ? khmerToEnglish[key]
            : khmerDisplayOverrides[key] || englishToKhmer[key];

        if (!translated && language === 'en') {
            const count = key.match(/^(\d+)\s*បទ$/);
            if (count) translated = `${count[1]} ${count[1] === '1' ? 'song' : 'songs'}`;
            const songCount = key.match(/^(\d+)\s*បទចម្រៀង$/);
            if (!translated && songCount) translated = `${songCount[1]} ${songCount[1] === '1' ? 'song' : 'songs'}`;
            const week = key.match(/^សប្តាហ៍ទី([០-៩0-9]+)$/);
            if (!translated && week) translated = `Week ${toEnglishDigits(week[1])}`;
            const psalmReference = key.match(/^ទំនុកតម្កើង\s+(.+)$/);
            if (!translated && psalmReference) translated = `Psalms ${toEnglishDigits(psalmReference[1])}`;
        } else if (!translated && language === 'km') {
            const count = key.match(/^(\d+)\s+songs?$/i);
            if (count) translated = `${count[1]} បទ`;
            const week = key.match(/^Week\s+(\d+)$/i);
            if (!translated && week) translated = `សប្តាហ៍ទី${toKhmerDigits(week[1])}`;
            const psalmReference = key.match(/^Psalms\s+(.+)$/i);
            if (!translated && psalmReference) translated = `ទំនុកតម្កើង ${toKhmerDigits(psalmReference[1])}`;
        }

        if (!translated) translated = key;
        const whitespace = original.match(/^(\s*)([\s\S]*?)(\s*)$/);
        return `${whitespace[1]}${translated}${whitespace[3]}`;
    }

    function toEnglishDigits(value) {
        return value.replace(/[០-៩]/g, digit => String('០១២៣៤៥៦៧៨៩'.indexOf(digit)));
    }

    function toKhmerDigits(value) {
        return value.replace(/\d/g, digit => '០១២៣៤៥៦៧៨៩'[Number(digit)]);
    }

    function translateTextNode(node) {
        if (!node || !node.parentElement || node.parentElement.closest('script, style, textarea')) return;

        const current = node.nodeValue;
        if (!originalText.has(node)) {
            originalText.set(node, current);
        } else if (renderedText.has(node) && current !== renderedText.get(node)) {
            originalText.set(node, current);
        }

        const translated = translatedValue(originalText.get(node));
        if (current !== translated) node.nodeValue = translated;
        renderedText.set(node, translated);
    }

    function translateAttributes(element) {
        const names = ['placeholder', 'title', 'aria-label', 'alt'];
        let originals = originalAttributes.get(element);
        let rendered = renderedAttributes.get(element);
        if (!originals) {
            originals = {};
            rendered = {};
            originalAttributes.set(element, originals);
            renderedAttributes.set(element, rendered);
        }

        names.forEach(name => {
            if (!element.hasAttribute(name)) return;
            const current = element.getAttribute(name);
            if (!(name in originals) || (name in rendered && current !== rendered[name])) {
                originals[name] = current;
            }
            const translated = translatedValue(originals[name]);
            if (current !== translated) element.setAttribute(name, translated);
            rendered[name] = translated;
        });
    }

    function translateTree(root) {
        if (root.nodeType === Node.TEXT_NODE) {
            translateTextNode(root);
            return;
        }
        if (root.nodeType !== Node.ELEMENT_NODE && root !== document.body) return;

        if (root.nodeType === Node.ELEMENT_NODE) translateAttributes(root);
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) translateTextNode(walker.currentNode);
        if (root.querySelectorAll) root.querySelectorAll('[placeholder], [title], [aria-label], [alt]').forEach(translateAttributes);
    }

    function applyLanguage() {
        document.documentElement.lang = language;
        document.title = language === 'en' ? 'Songs of Praise' : 'ចម្រៀងសរសើរដំកើងព្រះ';
        translateTree(document.body);
        const selector = document.getElementById('appLanguageSelect');
        if (selector) selector.value = language;
    }

    window.setAppLanguage = function (nextLanguage) {
        language = nextLanguage === 'en' ? 'en' : 'km';
        localStorage.setItem('app_language', language);
        applyLanguage();
    };

    document.addEventListener('DOMContentLoaded', () => {
        applyLanguage();
        const selector = document.getElementById('appLanguageSelect');
        if (selector) selector.addEventListener('change', () => window.setAppLanguage(selector.value));

        const observer = new MutationObserver(records => {
            records.forEach(record => {
                if (record.type === 'characterData') {
                    translateTextNode(record.target);
                } else if (record.type === 'attributes') {
                    translateAttributes(record.target);
                } else {
                    record.addedNodes.forEach(translateTree);
                }
            });
        });
        observer.observe(document.body, {
            subtree: true,
            childList: true,
            characterData: true,
            attributes: true,
            attributeFilter: ['placeholder', 'title', 'aria-label', 'alt']
        });
    });
})();
