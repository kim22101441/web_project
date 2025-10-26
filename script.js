/**
 * ADO YouTube 통합 웹페이지
 * YouTube Data API v3 연동 및 재생 목록 관리
 */

// YouTube Data API v3 설정
const YOUTUBE_API_KEY = 'AIzaSyAdWSY3LUHe3aIbHgwX_7LKbqOk1dmSmow';
const YOUTUBE_API_BASE_URL = 'https://www.googleapis.com/youtube/v3';

// YouTube API 상태 확인
let youtubeApiAvailable = true;

// 전역 변수
let currentSearchResults = [];
let userPlaylists = [];
let currentVideoId = null;
let selectedPlaylists = new Set();
let isLoginMode = true;
let supporterProfile = null;

// 플레이리스트 자동 재생 관련 변수
let currentPlaylist = null;
let currentPlaylistIndex = 0;
let isAutoPlayEnabled = true;

// API 클라이언트 (전역에서 먼저 정의)
class APIClient {
    constructor() {
        this.baseURL = window.__ADO_API_BASE || '/tx_03/api';
        this.isAuthenticated = false;
        this.userInfo = null;
        this.cache = new Map(); // API 응답 캐싱
        this.cacheTimeout = 5 * 60 * 1000; // 5분 캐시
        
        // 디버깅을 위한 로그
        console.log('APIClient 초기화:', {
            baseURL: this.baseURL,
            windowLocation: window.location.href
        });
    }
    
    // 캐시된 응답 확인
    getCachedResponse(key) {
        const cached = this.cache.get(key);
        if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
            return cached.data;
        }
        this.cache.delete(key);
        return null;
    }
    
    // 응답 캐싱
    setCachedResponse(key, data) {
        this.cache.set(key, {
            data: data,
            timestamp: Date.now()
        });
    }

    async request(endpoint, options = {}) {
        const url = `${this.baseURL}${endpoint}`;
        const defaultOptions = {
            headers: {
                'Content-Type': 'application/json',
            },
        };
        
        try {
            console.log('API 요청:', url, { ...defaultOptions, ...options });
            const response = await fetch(url, { ...defaultOptions, ...options });
            console.log('API 응답 상태:', response.status, response.statusText);
            
            if (!response.ok) {
                const errorText = await response.text();
                console.error('API 오류 응답:', errorText);
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }
            
            const data = await response.json();
            console.log('API 응답 데이터:', data);
            
            return data;
        } catch (error) {
            console.error('API 요청 오류:', error);
            if (error instanceof SyntaxError) {
                throw new Error('서버 응답을 파싱할 수 없습니다.');
            }
            throw error;
        }
    }

    async login(email, password) {
        const result = await this.request('/login.php', {
            method: 'POST',
            body: JSON.stringify({ email, password })
        });
        
        if (result.success) {
            this.isAuthenticated = true;
            this.userInfo = result.user;
        }
        
        return result;
    }

    async register(username, email, password) {
        try {
            console.log('API 클라이언트: 회원가입 요청', { username, email });
            const result = await this.request('/register.php', {
                method: 'POST',
                body: JSON.stringify({ username, email, password })
            });
            console.log('API 클라이언트: 회원가입 응답', result);
            
            if (result && result.success) {
                // 회원가입 성공 시 자동 로그인 처리
                const loginResult = await this.login(email, password);
                if (loginResult && loginResult.success) {
                    console.log('회원가입 후 자동 로그인 성공');
                    return {
                        success: true,
                        message: '회원가입에 성공했습니다. 자동으로 로그인되었습니다.',
                        user: loginResult.user
                    };
                }
            }
            
            return result;
        } catch (error) {
            console.error('API 클라이언트: 회원가입 오류', error);
            throw error;
        }
    }

    async logout() {
        try {
            await this.request('/logout.php', { method: 'POST' });
        } catch (error) {
            console.error('로그아웃 오류:', error);
        } finally {
            this.isAuthenticated = false;
            this.userInfo = null;
        }
    }

    async checkAuth() {
        try {
            const result = await this.request('/check_auth.php');
            if (result.success && result.logged_in) {
                this.isAuthenticated = true;
                this.userInfo = result.user;
            } else {
                this.isAuthenticated = false;
                this.userInfo = null;
            }
            return result;
        } catch (error) {
            this.isAuthenticated = false;
            this.userInfo = null;
            return { success: false, logged_in: false };
        }
    }

    isLoggedIn() {
        return this.isAuthenticated;
    }

    getUserInfo() {
        return this.userInfo;
    }

    async getPlaylists() {
        return await this.request('/playlists.php');
    }

    async createPlaylist(name) {
        return await this.request('/playlists.php', {
            method: 'POST',
            body: JSON.stringify({ name })
        });
    }

    async deletePlaylist(playlistId) {
        return await this.request(`/playlists.php?id=${playlistId}`, {
            method: 'DELETE'
        });
    }

    async getPlaylistVideos(playlistId) {
        return await this.request(`/playlist_videos.php?playlist_id=${playlistId}`);
    }

    async addVideoToPlaylist(playlistId, video) {
        console.log('API 클라이언트: 비디오를 플레이리스트에 추가', { playlistId, video });
        return await this.request('/playlist_videos.php', {
            method: 'POST',
            body: JSON.stringify({
                playlist_id: playlistId,
                video: video
            })
        });
    }

    async removeVideoFromPlaylist(playlistId, videoId) {
        return await this.request(`/playlist_videos.php?playlist_id=${playlistId}&video_id=${videoId}`, {
            method: 'DELETE'
        });
    }

    async addVideoToMultiplePlaylists(playlistIds, videoData) {
        const promises = playlistIds.map(playlistId => 
            this.addVideoToPlaylist(playlistId, videoData)
        );
        
        const results = await Promise.allSettled(promises);
        const successful = results.filter(r => r.status === 'fulfilled').length;
        
        return { successful, total: playlistIds.length };
    }

    // AI 추천 플레이리스트 관련 메서드
    async createAIPlaylist(searchQuery, recommendedVideos) {
        return await this.request('/ai_playlist.php', {
            method: 'POST',
            body: JSON.stringify({
                action: 'create_ai_playlist',
                search_query: searchQuery,
                recommended_videos: recommendedVideos
            })
        });
    }

    async getAIRecommendations(searchQuery, limit = 10) {
        return await this.request('/ai_playlist.php', {
            method: 'POST',
            body: JSON.stringify({
                action: 'get_ai_recommendations',
                search_query: searchQuery,
                limit: limit
            })
        });
    }
}

// API 클라이언트 인스턴스 생성
const apiClient = new APIClient();


// 디버깅: apiClient가 제대로 생성되었는지 확인
console.log('=== 스크립트 로딩 시작 ===');
console.log('apiClient 생성됨:', apiClient);
console.log('apiClient.baseURL:', apiClient.baseURL);

// 전역 오류 핸들러 추가
window.addEventListener('error', function(e) {
    console.error('=== JavaScript 오류 발생 ===');
    console.error('오류 메시지:', e.message);
    console.error('파일:', e.filename);
    console.error('라인:', e.lineno);
    console.error('컬럼:', e.colno);
    console.error('스택:', e.error ? e.error.stack : '스택 정보 없음');
});

// Promise 오류 핸들러 추가
window.addEventListener('unhandledrejection', function(e) {
    console.error('=== Promise 오류 발생 ===');
    console.error('오류:', e.reason);
    console.error('Promise:', e.promise);
});

// DOM 요소들 (지연 로딩으로 변경)
let searchInput, searchButton, searchResults, playlistNameInput, createPlaylistBtn, userPlaylistsContainer;

// DOM 요소 초기화 함수
function initializeDOMElements() {
    console.log('=== DOM 요소 초기화 ===');
    searchInput = document.getElementById('search-input');
    searchButton = document.getElementById('search-button');
    searchResults = document.getElementById('search-results');
    playlistNameInput = document.getElementById('playlist-name');
    createPlaylistBtn = document.getElementById('create-playlist-btn');
    userPlaylistsContainer = document.getElementById('user-playlists');
    
    console.log('DOM 요소 확인:');
    console.log('- searchInput:', searchInput);
    console.log('- searchButton:', searchButton);
    console.log('- searchResults:', searchResults);
    console.log('- playlistNameInput:', playlistNameInput);
    console.log('- createPlaylistBtn:', createPlaylistBtn);
    console.log('- userPlaylistsContainer:', userPlaylistsContainer);
    
    if (!searchInput) console.error('search-input 요소를 찾을 수 없습니다!');
    if (!searchButton) console.error('search-button 요소를 찾을 수 없습니다!');
    if (!searchResults) console.error('search-results 요소를 찾을 수 없습니다!');
    if (!playlistNameInput) console.error('playlist-name 요소를 찾을 수 없습니다!');
    if (!createPlaylistBtn) console.error('create-playlist-btn 요소를 찾을 수 없습니다!');
    if (!userPlaylistsContainer) console.error('user-playlists 요소를 찾을 수 없습니다!');
}

// DOM 요소 확인
console.log('DOM 요소 확인:');
console.log('searchInput:', searchInput);
console.log('searchButton:', searchButton);
console.log('searchResults:', searchResults);
console.log('playlistNameInput:', playlistNameInput);
console.log('createPlaylistBtn:', createPlaylistBtn);
console.log('userPlaylistsContainer:', userPlaylistsContainer);
const relatedVideosContainer = document.getElementById('related-videos');
const menuToggle = document.getElementById('menu-toggle');
const mainNav = document.querySelector('.main-nav');

/**
 * 페이지 로드 시 초기화
 */
document.addEventListener('DOMContentLoaded', function() {
    console.log('=== DOMContentLoaded 이벤트 발생 ===');
    
    // DOM 요소 초기화 (가장 먼저)
    initializeDOMElements();
    
    initializeApp();
    setupEventListeners();
    checkAuthStatus();
    loadPopularVideos();
    // 고정 미리보기 초기화
    initializeFloatingPreview();
    
    // 시스템 상태 확인
    setTimeout(() => {
        console.log('=== 페이지 로드 완료 - 시스템 상태 확인 ===');
        checkSystemStatus();
    }, 500);
    
    // 페이지 로드 시 플레이리스트 자동 로드
    setTimeout(async () => {
        console.log('페이지 로드 후 플레이리스트 로드 시작');
        await loadUserPlaylists();
        // 중복 AI 플레이리스트 정리
        await cleanupDuplicateAIPlaylists();
    }, 1000);
    // contact form removed from page, do not initialize
});

/**
 * 앱 초기화
 */
function initializeApp() {
    console.log('ADO YouTube 통합 웹페이지 초기화 중...');
    
    // 헤더 스크롤 효과
    window.addEventListener('scroll', handleHeaderScroll);
    
    // 부드러운 스크롤
    setupSmoothScroll();
    
    // 모바일 메뉴 토글
    setupMobileMenu();
}


/**
 * 이벤트 리스너 설정
 */
function setupEventListeners() {
    // 검색 기능
    console.log('검색 이벤트 리스너 설정 중...');
    console.log('searchButton:', searchButton);
    console.log('searchInput:', searchInput);
    
    if (searchButton) {
        console.log('검색 버튼 이벤트 리스너 추가');
        searchButton.addEventListener('click', function(e) {
            console.log('=== 검색 버튼 클릭됨 ===');
            e.preventDefault();
            e.stopPropagation();
            handleSearch();
        });
    } else {
        console.error('검색 버튼을 찾을 수 없습니다!');
    }
    
    if (searchInput) {
        console.log('검색 입력 필드 이벤트 리스너 추가');
    searchInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
                console.log('=== 검색 입력 엔터키 ===');
                e.preventDefault();
                e.stopPropagation();
            handleSearch();
        }
    });
    } else {
        console.error('검색 입력 필드를 찾을 수 없습니다!');
    }
    
    // 재생 목록 생성
    if (createPlaylistBtn) {
        console.log('플레이리스트 생성 버튼 이벤트 리스너 추가');
        createPlaylistBtn.addEventListener('click', function(e) {
            console.log('플레이리스트 생성 버튼 클릭됨');
            e.preventDefault();
            e.stopPropagation();
            createPlaylist();
        });
    } else {
        console.error('플레이리스트 생성 버튼을 찾을 수 없습니다!');
    }
    
    // Supporter Profile 이벤트 리스너
    setupSupporterProfileEventListeners();
    
    if (playlistNameInput) {
    playlistNameInput.addEventListener('keypress', function(e) {
        if (e.key === 'Enter') {
                console.log('플레이리스트 이름 입력 엔터키');
                e.preventDefault();
            createPlaylist();
        }
    });
    }

    // Playlist modal buttons (modal close/cancel/add)
    const modalCloseBtn = document.querySelector('.modal-close');
    if (modalCloseBtn) modalCloseBtn.addEventListener('click', closePlaylistModal);
    const modalCancel = document.querySelector('.modal-btn.secondary');
    if (modalCancel) modalCancel.addEventListener('click', closePlaylistModal);
    const modalAdd = document.querySelector('.modal-btn.primary');
    if (modalAdd) modalAdd.addEventListener('click', addToSelectedPlaylists);

    // Login button wired here (HTML had inline onclick)
    const loginBtn = document.getElementById('login-btn');
    if (loginBtn) loginBtn.addEventListener('click', openAuthModal);
    
    // 검색 입력 실시간 검색 (디바운싱)
    let searchTimeout;
    searchInput.addEventListener('input', function() {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            if (this.value.length > 2) {
                handleSearch();
            }
        }, 500);
    });
    
        // Delegated click handler for static/top5 video tiles
        document.addEventListener('click', function (e) {
            // Find the nearest .video-item ancestor
            let el = e.target;
            while (el && el !== document.body && !el.classList.contains('video-item')) {
                el = el.parentElement;
            }
            if (!el || el === document.body) return;

            if (el.classList && el.classList.contains('video-item')) {
                // If the click was on the add-to-playlist button or other controls, ignore here
                if (e.target.closest('.add-to-playlist') || e.target.closest('.play-button') || e.target.closest('.remove-video')) return;

                // Try data attribute first
                let vid = el.getAttribute('data-video-id');
                if (!vid) {
                    // fallback: try to extract from internal img src
                    const img = el.querySelector('img');
                    if (img && img.src) {
                        const m = img.src.match(/\/vi\/([^\/]+)\//);
                        if (m) vid = m[1];
                    }
                }

                if (vid) {
                    // Use existing playVideo function to open modal and autoplay
                    playVideo(vid);
                    e.preventDefault();
                }
            }
        });
}

/**
 * 헤더 스크롤 효과
 */
function handleHeaderScroll() {
    const header = document.querySelector('.main-header');
    if (window.scrollY > 100) {
        header.classList.add('scrolled');
    } else {
        header.classList.remove('scrolled');
    }
}

/**
 * 부드러운 스크롤 설정
 */
function setupSmoothScroll() {
    document.querySelectorAll('a[href^="#"]').forEach(anchor => {
        anchor.addEventListener('click', function (e) {
            e.preventDefault();
            const target = document.querySelector(this.getAttribute('href'));
            if (target) {
                target.scrollIntoView({
                    behavior: 'smooth',
                    block: 'start'
                });
            }
        });
    });
}

/**
 * 모바일 메뉴 설정 (개선된 반응형)
 */
function setupMobileMenu() {
    if (menuToggle && mainNav) {
    menuToggle.addEventListener('click', function() {
        this.classList.toggle('active');
        mainNav.classList.toggle('active');
            
            // 메뉴가 열릴 때 body 스크롤 방지
            if (mainNav.classList.contains('active')) {
                document.body.style.overflow = 'hidden';
            } else {
                document.body.style.overflow = 'auto';
            }
    });
    
    // 메뉴 링크 클릭 시 메뉴 닫기
    mainNav.addEventListener('click', function(e) {
        if (e.target.classList.contains('nav-link')) {
            menuToggle.classList.remove('active');
            mainNav.classList.remove('active');
                document.body.style.overflow = 'auto';
            }
        });
        
        // 외부 클릭 시 메뉴 닫기
        document.addEventListener('click', function(e) {
            if (!menuToggle.contains(e.target) && !mainNav.contains(e.target)) {
                menuToggle.classList.remove('active');
                mainNav.classList.remove('active');
                document.body.style.overflow = 'auto';
            }
        });
        
        // ESC 키로 메뉴 닫기
        document.addEventListener('keydown', function(e) {
            if (e.key === 'Escape' && mainNav.classList.contains('active')) {
                menuToggle.classList.remove('active');
                mainNav.classList.remove('active');
                document.body.style.overflow = 'auto';
            }
        });
    }
}

/**
 * 섹션으로 스크롤
 */
function scrollToSection(sectionId) {
    const section = document.getElementById(sectionId + '-section');
    if (section) {
        section.scrollIntoView({
            behavior: 'smooth',
            block: 'start'
        });
    }
}

/**
 * YouTube 검색 실행
 */
async function handleSearch() {
    const query = searchInput.value.trim();
    console.log('=== 검색 시작 ===');
    console.log('검색어:', query);
    console.log('searchResults 요소:', searchResults);
    
    if (!query) {
        console.log('검색어가 비어있음 - 플레이스홀더 표시');
        showSearchPlaceholder();
        return;
    }
    
    console.log('로딩 상태 표시');
    showSearchLoading();
    
    try {
        console.log('YouTube 검색 API 호출 중...');
        const results = await searchYouTube(query);
        console.log('=== 검색 결과 받음 ===');
        console.log('결과 개수:', results ? results.length : 0);
        console.log('결과 데이터:', results);
        
        if (!results || results.length === 0) {
            console.log('검색 결과가 없음');
            showNoResults();
            return;
        }
        
        currentSearchResults = results;
        console.log('검색 결과 표시 시작');
        displaySearchResults(results);
        
        // 관련 동영상 로드
        if (results.length > 0) {
            console.log('관련 동영상 로드 시작');
            loadRelatedVideos(results[0].id);
        }
        
        console.log('=== 검색 완료 ===');
        
    } catch (error) {
        console.error('=== 검색 오류 ===');
        console.error('오류 내용:', error);
        showSearchError();
    }
}

/**
 * YouTube API 검색 (개선된 오류 처리)
 */
async function searchYouTube(query) {
    const searchQuery = query.includes('ADO') ? query : `ADO ${query}`;

    // 캐시된 결과 확인
    const cacheKey = `youtube_search_${searchQuery}`;
    const cachedResult = apiClient.getCachedResponse(cacheKey);
    if (cachedResult) {
        console.log('캐시된 YouTube 검색 결과 사용:', cachedResult.length, '개');
        return cachedResult;
    }

    try {
        // 프록시 서버를 통해 YouTube API 호출
        const response = await fetch('/tx_03/api/youtube_search.php', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ query: searchQuery })
        });
        
    if (!response.ok) {
            throw new Error('YouTube 검색 API 호출에 실패했습니다.');
    }
        
    const data = await response.json();
        
        if (!data.success) {
            throw new Error(data.message || 'YouTube 검색에 실패했습니다.');
        }
        
        if (!data.videos || data.videos.length === 0) {
            console.log('검색 결과가 없습니다.');
            return [];
        }
        
        // 결과 캐싱
        apiClient.setCachedResponse(cacheKey, data.videos);
        
        console.log('YouTube 검색 완료:', data.videos.length, '개 비디오');
        return data.videos;
        
    } catch (error) {
        console.error('YouTube 검색 오류:', error);
        // YouTube API 오류가 발생해도 계속 사용 가능하도록 설정
        youtubeApiAvailable = true;
        throw error;
    }
}

/**
 * 검색 결과 표시 (개인화 추천 포함)
 */
function displaySearchResults(results) {
    console.log('=== 검색 결과 표시 시작 ===');
    console.log('결과 데이터:', results);
    console.log('searchResults 요소:', searchResults);
    
    // searchResults 요소가 없으면 다시 찾기
    if (!searchResults) {
        console.log('searchResults 요소가 없음 - 다시 찾기 시도');
        searchResults = document.getElementById('search-results');
        console.log('다시 찾은 searchResults:', searchResults);
    }
    
    if (!searchResults) {
        console.error('searchResults 요소를 찾을 수 없습니다!');
        return;
    }
    
    if (!results || results.length === 0) {
        console.log('검색 결과가 없습니다.');
        showNoResults();
        return;
    }
    
    console.log('검색 결과 개수:', results.length);
    
    // 기존 내용 지우기
    console.log('기존 내용 지우기');
    console.log('기존 innerHTML:', searchResults.innerHTML);
    searchResults.innerHTML = '';
    searchResults.classList.remove('search-placeholder');
    
    console.log('비디오 카드 생성 시작');
    results.forEach((video, index) => {
        console.log(`비디오 ${index + 1}:`, video.title);
        const videoCard = createVideoCard(video);
        console.log('생성된 비디오 카드:', videoCard);
        if (videoCard) {
        searchResults.appendChild(videoCard);
            console.log(`비디오 카드 ${index + 1} 추가 완료`);
        } else {
            console.error(`비디오 카드 ${index + 1} 생성 실패`);
        }
    });
    
    console.log('최종 searchResults innerHTML:', searchResults.innerHTML);
    console.log('검색 결과 표시 완료');
    
    // AI 추천 플레이리스트 자동 생성
    if (apiClient.isLoggedIn()) {
        console.log('로그인된 사용자 - AI 추천 플레이리스트 생성');
        generateAIRecommendedPlaylist(results);
    } else {
        console.log('로그인되지 않은 사용자 - AI 추천 건너뜀');
    }
    
    // 생성된 플레이리스트 표시
    setTimeout(() => {
        displayGeneratedPlaylists();
    }, 1000);
}

/**
 * 중복 AI 플레이리스트 정리
 */
async function cleanupDuplicateAIPlaylists() {
    try {
        const playlists = await apiClient.getPlaylists();
        if (!playlists || !playlists.success) return;
        
        const aiPlaylists = playlists.playlists.filter(p => p.is_ai_generated === 1);
        const playlistGroups = {};
        
        // 같은 이름의 플레이리스트들을 그룹화
        aiPlaylists.forEach(playlist => {
            if (!playlistGroups[playlist.name]) {
                playlistGroups[playlist.name] = [];
            }
            playlistGroups[playlist.name].push(playlist);
        });
        
        // 중복된 플레이리스트들 삭제 (가장 최근 것만 남기고)
        for (const [name, group] of Object.entries(playlistGroups)) {
            if (group.length > 1) {
                console.log(`중복 AI 플레이리스트 발견: ${name} (${group.length}개)`);
                
                // 생성일 기준으로 정렬 (최신 것 제외하고 삭제)
                group.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
                const toDelete = group.slice(1); // 첫 번째(최신) 제외하고 나머지 삭제
                
                for (const playlist of toDelete) {
                    try {
                        await apiClient.deletePlaylist(playlist.id);
                        console.log(`중복 플레이리스트 삭제: ${playlist.name} (ID: ${playlist.id})`);
                    } catch (error) {
                        console.error(`플레이리스트 삭제 실패: ${playlist.name}`, error);
                    }
                }
            }
        }
        
        // 플레이리스트 목록 새로고침
        await loadUserPlaylists();
        
    } catch (error) {
        console.error('중복 플레이리스트 정리 오류:', error);
    }
}

/**
 * AI 추천 플레이리스트 자동 생성
 */
async function generateAIRecommendedPlaylist(searchResults) {
    console.log('=== AI 추천 플레이리스트 생성 시작 ===');
    console.log('검색 결과 개수:', searchResults.length);
    
    try {
        // 검색어 기반으로 플레이리스트 이름 생성 (이모지 제거)
        const searchQuery = searchInput.value.trim();
        const playlistName = `AI 추천: ${searchQuery} 관련 음악`;
        
        console.log('플레이리스트 이름:', playlistName);
        
        // 중복 체크: 같은 이름의 AI 플레이리스트가 이미 존재하는지 확인
        const existingPlaylists = await apiClient.getPlaylists();
        if (existingPlaylists && existingPlaylists.success) {
            const duplicatePlaylist = existingPlaylists.playlists.find(playlist => 
                playlist.name === playlistName && playlist.is_ai_generated === 1
            );
            
            if (duplicatePlaylist) {
                console.log('이미 존재하는 AI 플레이리스트:', duplicatePlaylist.name);
                showNotification('이미 같은 검색어로 생성된 AI 플레이리스트가 있습니다.', 'info');
                return;
            }
        }
        
        // AI 알고리즘으로 추천 곡들 선별
        const recommendedVideos = selectRecommendedVideos(searchResults, searchQuery);
        
        if (recommendedVideos.length === 0) {
            console.log('추천할 곡이 없습니다.');
            showNotification('추천할 곡을 찾을 수 없습니다. 다른 검색어를 시도해보세요.', 'warning');
            return;
        }
        
        console.log('선별된 추천 곡 개수:', recommendedVideos.length);
        
        // AI 추천 플레이리스트 생성 (API 사용)
        const result = await apiClient.createAIPlaylist(searchQuery, recommendedVideos);
        
        if (result.success) {
            console.log('AI 추천 플레이리스트 생성 성공:', result);
            
            // 사용자에게 알림
            showNotification(`🎯 AI가 "${playlistName}" 플레이리스트를 생성했습니다! (${result.added_videos || recommendedVideos.length}개 곡 추가)`, 'success');
            
            // 플레이리스트 목록 새로고침
            await loadUserPlaylists();
            
            // AI 추천 플레이리스트 섹션 표시
            displayAIRecommendedPlaylist(result.playlist, recommendedVideos);
            
            // 생성된 플레이리스트 섹션도 업데이트
            setTimeout(() => {
                displayGeneratedPlaylists();
            }, 500);
            
        } else {
            console.error('AI 추천 플레이리스트 생성 실패:', result.message);
            showNotification('AI 추천 플레이리스트 생성에 실패했습니다.', 'error');
        }
        
    } catch (error) {
        console.error('AI 추천 플레이리스트 생성 오류:', error);
        showNotification('AI 추천 플레이리스트 생성 중 오류가 발생했습니다.', 'error');
    }
}

/**
 * AI 알고리즘으로 추천 곡들 선별
 */
function selectRecommendedVideos(searchResults, searchQuery) {
    console.log('=== AI 알고리즘으로 추천 곡 선별 시작 ===');
    console.log('검색 결과 개수:', searchResults.length);
    console.log('검색어:', searchQuery);
    
    if (!searchResults || searchResults.length === 0) {
        console.log('검색 결과가 없습니다.');
        return [];
    }
    
    // 검색어 분석
    const queryKeywords = searchQuery.toLowerCase().split(' ').filter(word => word.length > 1);
    console.log('검색 키워드:', queryKeywords);
    
    // 추천 점수 계산
    const scoredVideos = searchResults.map((video, index) => {
        let score = 0;
        
        // 1. 제목 매칭 점수 (30%)
        const titleMatch = queryKeywords.some(keyword => 
            video.title.toLowerCase().includes(keyword)
        );
        if (titleMatch) score += 30;
        
        // 2. 채널 신뢰도 점수 (25%)
        const trustedChannels = ['ADO', 'Ado', 'Universal Music Japan', 'Sony Music', 'avex', 'EMI'];
        const channelTrust = trustedChannels.some(channel => 
            video.channelTitle && video.channelTitle.toLowerCase().includes(channel.toLowerCase())
        );
        if (channelTrust) score += 25;
        
        // 3. 조회수 기반 인기도 점수 (20%)
        const viewCount = parseInt(video.viewCount) || 0;
        if (viewCount > 10000000) score += 20; // 1000만 이상
        else if (viewCount > 1000000) score += 15; // 100만 이상
        else if (viewCount > 100000) score += 10; // 10만 이상
        else if (viewCount > 10000) score += 5; // 1만 이상
        
        // 4. 최신성 점수 (10%)
        const publishedAt = new Date(video.publishedAt);
        const daysSincePublished = (Date.now() - publishedAt.getTime()) / (1000 * 60 * 60 * 24);
        if (daysSincePublished < 30) score += 10;
        else if (daysSincePublished < 90) score += 5;
        
        // 5. 재생 시간 적절성 점수 (10%)
        const duration = parseDuration(video.duration);
        if (duration >= 120 && duration <= 300) score += 10; // 2-5분
        else if (duration >= 60 && duration <= 600) score += 5; // 1-10분
        
        // 6. 랜덤 요소 (5%)
        score += Math.random() * 5;
        
        console.log(`비디오 ${index + 1}: "${video.title}" - 점수: ${score.toFixed(1)}`);
        
        return { ...video, aiScore: score };
    });
    
    // 점수순으로 정렬하고 상위 곡들 선택
    const sortedVideos = scoredVideos.sort((a, b) => b.aiScore - a.aiScore);
    
    // 최소 5개, 최대 10개 곡 선택 (검색 결과가 충분한 경우)
    const minCount = 5;
    const maxCount = 10;
    const availableCount = Math.min(maxCount, searchResults.length);
    const recommendedCount = Math.max(minCount, availableCount);
    
    const recommended = sortedVideos.slice(0, recommendedCount);
    
    console.log('=== AI 추천 곡 선별 완료 ===');
    console.log('선택된 곡 개수:', recommended.length);
    console.log('추천 곡들:', recommended.map(v => ({ 
        title: v.title, 
        score: v.aiScore.toFixed(1),
        channel: v.channelTitle 
    })));
    
    return recommended;
}

/**
 * 재생 시간 파싱 (ISO 8601 형식)
 */
function parseDuration(duration) {
    if (!duration) return 0;
    
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return 0;
    
    const hours = parseInt(match[1]) || 0;
    const minutes = parseInt(match[2]) || 0;
    const seconds = parseInt(match[3]) || 0;
    
    return hours * 3600 + minutes * 60 + seconds;
}

/**
 * AI 추천 플레이리스트 표시
 */
function displayAIRecommendedPlaylist(playlist, recommendedVideos) {
    const searchQuery = searchInput.value.trim();
    // AI 추천 섹션이 없으면 생성
    let aiSection = document.getElementById('ai-recommended-playlist');
    if (!aiSection) {
        aiSection = document.createElement('section');
        aiSection.id = 'ai-recommended-playlist';
        aiSection.className = 'content-section ai-recommended';
        
        // 검색 결과 섹션 다음에 삽입
        const searchSection = document.getElementById('search-results').parentNode;
        if (searchSection && searchSection.children.length > 1) {
            searchSection.insertBefore(aiSection, searchSection.children[1]);
        } else {
            searchSection.appendChild(aiSection);
        }
    }
    
    const html = `
        <div class="section-header">
            <h2>🤖 AI 맞춤 추천 플레이리스트</h2>
            <p>당신의 검색어를 분석하여 AI가 선별한 음악들입니다</p>
        </div>
        <div class="ai-playlist-info">
            <div class="playlist-card ai-recommended">
                <div class="playlist-header">
                    <h3 class="playlist-title">${playlist.name}</h3>
                    <p class="playlist-count">${recommendedVideos.length}개 곡</p>
                </div>
                <div class="ai-recommendation-details">
                    <div class="recommendation-reason">
                        <strong>추천 이유:</strong> "${searchQuery}" 검색어를 기반으로 AI가 선별한 고품질 음악들
                    </div>
                    <div class="recommendation-stats">
                        <span class="stat">채널 신뢰도: ${Math.round((recommendedVideos.filter(v => v.channelTitle && (v.channelTitle.includes('ADO') || v.channelTitle.includes('Ado'))).length / recommendedVideos.length) * 100)}%</span>
                        <span class="stat">평균 조회수: ${Math.round(recommendedVideos.reduce((sum, v) => sum + (parseInt(v.viewCount) || 0), 0) / recommendedVideos.length).toLocaleString()}</span>
                    </div>
                </div>
            </div>
        </div>
        <div class="recommended-videos">
            <h3>추천된 곡들</h3>
            <div class="video-grid">
                ${recommendedVideos.map(video => `
                    <div class="video-card ai-recommended" data-video-id="${video.id}">
                        <div class="ai-score-badge">AI 점수: ${Math.round(video.aiScore)}</div>
                        <div class="video-thumbnail">
                            <img src="${video.thumbnail}" alt="${video.title}" loading="lazy">
                            <div class="video-duration">${formatDuration(video.duration)}</div>
                            <div class="video-overlay">
                                <button class="play-btn" onclick="playVideo('${video.id}')">
                                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <polygon points="5,3 19,12 5,21"></polygon>
                                    </svg>
                                </button>
                                <button class="add-to-playlist-btn" onclick="openPlaylistModal('${video.id}')">
                                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                        <line x1="12" y1="5" x2="12" y2="19"></line>
                                        <line x1="5" y1="12" x2="19" y2="12"></line>
                                    </svg>
                                </button>
                            </div>
                        </div>
                        <div class="video-info">
                            <h3 class="video-title">${video.title}</h3>
                            <p class="video-channel">${video.channelTitle}</p>
                            <div class="ai-recommendation-reason">
                                ${getAIRecommendationReason(video)}
                            </div>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `;
    
    aiSection.innerHTML = html;
}

/**
 * AI 추천 이유 생성
 */
function getAIRecommendationReason(video) {
    const reasons = [];
    
    if (video.channelTitle && (video.channelTitle.includes('ADO') || video.channelTitle.includes('Ado'))) {
        reasons.push('공식 채널');
    }
    
    if (parseInt(video.viewCount) > 1000000) {
        reasons.push('인기 곡');
    } else if (parseInt(video.viewCount) > 100000) {
        reasons.push('인기 있는 곡');
    }
    
    if (video.title && (video.title.toLowerCase().includes('music') || video.title.toLowerCase().includes('song'))) {
        reasons.push('음악 콘텐츠');
    }
    
    if (video.aiScore > 80) {
        reasons.push('고품질 추천');
    } else if (video.aiScore > 60) {
        reasons.push('추천 곡');
    }
    
    if (reasons.length === 0) {
        reasons.push('AI 추천');
    }
    
    return reasons.join(' • ');
}

/**
 * 생성된 플레이리스트 표시
 */
async function displayGeneratedPlaylists() {
    console.log('생성된 플레이리스트 표시 시작');
    
    if (!apiClient.isLoggedIn()) {
        console.log('로그인되지 않음 - 플레이리스트 표시 건너뜀');
        return;
    }
    
    try {
        // 사용자 플레이리스트 로드
        const playlists = await apiClient.getPlaylists();
        console.log('로드된 플레이리스트:', playlists);
        
        // AI 생성 플레이리스트만 필터링
        const aiPlaylists = playlists.filter(playlist => playlist.is_ai_generated);
        console.log('AI 생성 플레이리스트:', aiPlaylists);
        
        if (aiPlaylists.length === 0) {
            console.log('AI 생성 플레이리스트가 없습니다.');
            return;
        }
        
        // 생성된 플레이리스트 섹션 표시
        showGeneratedPlaylistsSection(aiPlaylists);
        
    } catch (error) {
        console.error('생성된 플레이리스트 표시 오류:', error);
    }
}

/**
 * 생성된 플레이리스트 섹션 표시
 */
function showGeneratedPlaylistsSection(playlists) {
    // 생성된 플레이리스트 섹션이 없으면 생성
    let generatedSection = document.getElementById('generated-playlists');
    if (!generatedSection) {
        generatedSection = document.createElement('section');
        generatedSection.id = 'generated-playlists';
        generatedSection.className = 'content-section generated-playlists';
        
        // 검색 결과 섹션 다음에 삽입
        const searchSection = document.getElementById('search-results').parentNode;
        if (searchSection && searchSection.children.length > 1) {
            searchSection.insertBefore(generatedSection, searchSection.children[1]);
        } else {
            searchSection.appendChild(generatedSection);
        }
    }
    
    const html = `
        <div class="section-header">
            <h2>🎵 생성된 플레이리스트</h2>
            <p>AI가 자동으로 생성한 맞춤 플레이리스트들입니다</p>
        </div>
        <div class="playlist-grid">
            ${playlists.map(playlist => `
                <div class="playlist-card generated" data-playlist-id="${playlist.id}">
                    <div class="playlist-header">
                        <h3 class="playlist-title">${playlist.name}</h3>
                        <p class="playlist-count">${playlist.video_count || 0}개 곡</p>
                    </div>
                    <div class="playlist-description">
                        <p>${playlist.description || 'AI가 자동으로 생성한 플레이리스트입니다.'}</p>
                    </div>
                    <div class="playlist-actions">
                        <button class="play-btn" onclick="playPlaylist('${playlist.id}')">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <polygon points="5,3 19,12 5,21"></polygon>
                            </svg>
                            재생
                        </button>
                        <button class="view-btn" onclick="viewPlaylist('${playlist.id}')">
                            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                                <circle cx="12" cy="12" r="3"></circle>
                            </svg>
                            보기
                        </button>
                    </div>
                </div>
            `).join('')}
        </div>
    `;
    
    generatedSection.innerHTML = html;
}

/**
 * 플레이리스트 재생 (자동 재생 기능 포함)
 */
async function playPlaylist(playlistId) {
    console.log('=== 플레이리스트 재생 시작 ===');
    console.log('플레이리스트 ID:', playlistId);
    
    try {
        // 플레이리스트 비디오 로드
        const result = await apiClient.getPlaylistVideos(playlistId);
        if (!result || !result.success || !result.videos || result.videos.length === 0) {
            showNotification('플레이리스트에 재생할 곡이 없습니다.', 'warning');
            return;
        }
        
        // 현재 플레이리스트 정보 설정
        currentPlaylist = {
            id: playlistId,
            videos: result.videos,
            currentIndex: 0
        };
        currentPlaylistIndex = 0;
        
        console.log('플레이리스트 설정 완료:', currentPlaylist);
        
        // 첫 번째 곡 재생
        const firstVideo = result.videos[0];
        playVideoFromPlaylist(firstVideo.video_id, 0);
        
        showNotification(`플레이리스트 재생 시작: ${result.videos.length}개 곡`, 'success');
        
    } catch (error) {
        console.error('플레이리스트 재생 오류:', error);
        showNotification('플레이리스트 재생에 실패했습니다.', 'error');
    }
}

/**
 * 플레이리스트에서 특정 곡 재생
 */
function playVideoFromPlaylist(videoId, index) {
    console.log('=== 플레이리스트에서 곡 재생 ===');
    console.log('비디오 ID:', videoId);
    console.log('인덱스:', index);
    
    if (currentPlaylist) {
        currentPlaylistIndex = index;
        currentPlaylist.currentIndex = index;
    }
    
    // 기존 playVideo 함수 호출
    playVideo(videoId);
}

/**
 * 플레이리스트 보기
 */
function viewPlaylist(playlistId) {
    console.log('플레이리스트 보기:', playlistId);
    loadPlaylistVideos(playlistId).then(videos => {
        displayPlaylistVideos(playlistId, videos);
    });
}

/**
 * 플레이리스트 비디오 표시
 */
function displayPlaylistVideos(playlistId, videos) {
    // 플레이리스트 비디오 모달 생성
    let modal = document.getElementById('playlist-videos-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'playlist-videos-modal';
        modal.className = 'playlist-videos-modal';
        modal.innerHTML = `
            <div class="modal-overlay"></div>
            <div class="modal-content">
                <div class="modal-header">
                    <h3>플레이리스트 곡들</h3>
                    <button class="modal-close" onclick="closePlaylistVideosModal()">×</button>
                </div>
                <div class="modal-body">
                    <div id="playlist-videos-list" class="playlist-videos-list"></div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
    }
    
    const videosList = document.getElementById('playlist-videos-list');
    videosList.innerHTML = videos.map(video => `
        <div class="playlist-video-item" data-video-id="${video.video_id}">
            <div class="playlist-video-thumbnail">
                <img src="${video.video_thumbnail}" alt="${video.video_title}">
            </div>
            <div class="playlist-video-info">
                <h4 class="playlist-video-title">${video.video_title}</h4>
                <p class="playlist-video-duration">${formatDuration(video.video_duration)}</p>
            </div>
            <button class="play-video-btn" onclick="playVideo('${video.video_id}')">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <polygon points="5,3 19,12 5,21"></polygon>
                </svg>
            </button>
        </div>
    `).join('');
    
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
}

/**
 * 플레이리스트 비디오 모달 닫기
 */
function closePlaylistVideosModal() {
    const modal = document.getElementById('playlist-videos-modal');
    if (modal) {
        modal.classList.remove('active');
        document.body.style.overflow = '';
    }
}


/**
 * 동영상 카드 생성
 */
function createVideoCard(video) {
    const card = document.createElement('div');
    card.className = 'video-card';

    // thumbnail wrapper
    const thumb = document.createElement('div');
    thumb.className = 'video-thumbnail';
    
    // 썸네일 이미지 (지연 로딩 및 오류 처리 강화)
    const thumbImg = document.createElement('img');
    thumbImg.src = video.thumbnail;
    thumbImg.alt = video.title;
    thumbImg.loading = 'lazy';
    thumbImg.decoding = 'async';
    thumbImg.style.cursor = 'pointer';
    
    // 이미지 로딩 오류 처리
    thumbImg.onerror = function() {
        this.src = 'https://via.placeholder.com/320x180/1a1a1a/ffffff?text=No+Image';
        this.alt = '이미지를 불러올 수 없습니다';
    };
    
    // 이미지 로딩 완료 시 페이드인 효과
    thumbImg.onload = function() {
        this.style.opacity = '0';
        this.style.transition = 'opacity 0.3s ease';
        setTimeout(() => {
            this.style.opacity = '1';
        }, 100);
    };
    
    // 썸네일 이미지 클릭 이벤트
    thumbImg.addEventListener('click', function(e) {
        console.log('썸네일 이미지 클릭됨, 비디오 ID:', video.id);
        e.preventDefault();
        e.stopPropagation();
        playVideo(video.id);
    });
    
    thumb.appendChild(thumbImg);

    // play button
    const playBtn = document.createElement('div');
    playBtn.className = 'play-button';
    playBtn.setAttribute('role', 'button');
    playBtn.setAttribute('aria-label', `Play ${video.title}`);
    playBtn.tabIndex = 0;
    playBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><polygon points="5,3 19,12 5,21"></polygon></svg>`;
    playBtn.addEventListener('click', function(e) {
        console.log('재생 버튼 클릭됨, 비디오 ID:', video.id);
        e.preventDefault();
        e.stopPropagation();
        playVideo(video.id);
    });
    
    // 비디오 카드 전체 클릭 이벤트 추가
    card.addEventListener('click', function(e) {
        console.log('=== 비디오 카드 클릭 이벤트 발생 ===');
        console.log('비디오 ID:', video.id);
        console.log('비디오 제목:', video.title);
        console.log('클릭된 요소:', e.target);
        console.log('이벤트 타입:', e.type);
        e.preventDefault();
        e.stopPropagation();
        playVideo(video.id);
    });
    
    // 터치 이벤트도 추가 (모바일용)
    card.addEventListener('touchend', function(e) {
        console.log('=== 비디오 카드 터치 이벤트 발생 ===');
        console.log('비디오 ID:', video.id);
        console.log('비디오 제목:', video.title);
        e.preventDefault();
        e.stopPropagation();
        playVideo(video.id);
    });
    playBtn.addEventListener('keydown', (e) => { 
        if (e.key === 'Enter' || e.key === ' ') {
            console.log('재생 버튼 키보드 이벤트, 비디오 ID:', video.id);
            e.preventDefault();
            playVideo(video.id);
        }
    });

    // duration
    const durationDiv = document.createElement('div');
    durationDiv.className = 'video-duration';
    durationDiv.textContent = formatDuration(video.duration);

    // 플레이리스트 추가 버튼
    const addToPlaylistBtn = document.createElement('button');
    addToPlaylistBtn.className = 'add-to-playlist-btn';
    addToPlaylistBtn.setAttribute('role', 'button');
    addToPlaylistBtn.setAttribute('aria-label', `Add ${video.title} to playlist`);
    addToPlaylistBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>`;
    addToPlaylistBtn.addEventListener('click', function(e) {
        console.log('플레이리스트 추가 버튼 클릭됨, 비디오 ID:', video.id);
        e.preventDefault();
        e.stopPropagation();
        openPlaylistModal(video.id);
    });

    thumb.appendChild(playBtn);
    thumb.appendChild(addToPlaylistBtn);
    thumb.appendChild(durationDiv);

    // info
    const info = document.createElement('div');
    info.className = 'video-info';

    const titleEl = document.createElement('h3');
    titleEl.className = 'video-title';
    titleEl.textContent = video.title;

    const channelEl = document.createElement('p');
    channelEl.className = 'video-channel';
    channelEl.textContent = video.channelTitle;

    const addBtn = document.createElement('button');
    addBtn.className = 'add-to-playlist';
    addBtn.type = 'button';
    addBtn.textContent = '재생 목록에 추가';
    addBtn.addEventListener('click', function(e) {
        console.log('플레이리스트 추가 버튼 클릭됨, videoId:', video.id);
        e.preventDefault();
        e.stopPropagation();
        openPlaylistModal(video.id);
    });

    info.appendChild(titleEl);
    info.appendChild(channelEl);
    info.appendChild(addBtn);

    card.appendChild(thumb);
    card.appendChild(info);

    return card;
}

/**
 * 재생 목록 선택기 표시 (체크박스 모달)
 */
function showPlaylistSelector(videoId) {
    if (userPlaylists.length === 0) {
        alert('먼저 재생 목록을 생성해주세요.');
        return;
    }
    
    currentVideoId = videoId;
    selectedPlaylists.clear();
    openPlaylistModal();
}

/**
 * 플레이리스트 모달 열기
 */
function openPlaylistModal(videoId) {
    console.log('플레이리스트 모달 열기, videoId:', videoId);
    
    if (!apiClient.isLoggedIn()) {
        console.log('로그인되지 않음 - 인증 모달 열기');
        showNotification('로그인이 필요합니다.', 'error');
        openAuthModal();
        return;
    }
    
    currentVideoId = videoId;
    const modal = document.getElementById('playlist-modal');
    const optionsContainer = document.getElementById('playlist-options');
    
    console.log('플레이리스트 모달 요소:', modal);
    console.log('옵션 컨테이너 요소:', optionsContainer);
    
    if (!modal) {
        console.error('플레이리스트 모달을 찾을 수 없습니다!');
        return;
    }
    
    if (!optionsContainer) {
        console.error('플레이리스트 옵션 컨테이너를 찾을 수 없습니다!');
        return;
    }
    
    // 기존 옵션들 제거
    optionsContainer.innerHTML = '';
    
    // 재생 목록 옵션들 생성
    userPlaylists.forEach(playlist => {
        const option = document.createElement('div');
        option.className = 'playlist-option';
        option.innerHTML = `
            <input type="checkbox" class="playlist-checkbox" id="playlist-${playlist.id}" value="${playlist.id}">
            <label for="playlist-${playlist.id}" class="playlist-option-label">
                ${playlist.name}
                <span class="playlist-option-count">(${playlist.video_count || 0}개 동영상)</span>
            </label>
        `;
        
        // 체크박스 이벤트 리스너
        const checkbox = option.querySelector('.playlist-checkbox');
        checkbox.addEventListener('change', function() {
            if (this.checked) {
                selectedPlaylists.add(playlist.id);
                option.classList.add('selected');
            } else {
                selectedPlaylists.delete(playlist.id);
                option.classList.remove('selected');
            }
        });
        
        // 옵션 클릭 이벤트 (체크박스 토글)
        option.addEventListener('click', function(e) {
            if (e.target !== checkbox) {
                checkbox.checked = !checkbox.checked;
                checkbox.dispatchEvent(new Event('change'));
            }
        });
        
        optionsContainer.appendChild(option);
    });
    
    modal.classList.add('active');
    console.log('플레이리스트 모달 활성화됨');
    document.body.style.overflow = 'hidden'; // 배경 스크롤 방지
    
    // ESC 키로 모달 닫기
    document.addEventListener('keydown', handleModalKeydown);
    
    // 오버레이 클릭으로 모달 닫기
    const overlay = modal.querySelector('.modal-overlay');
    overlay.addEventListener('click', closePlaylistModal);
}

/**
 * 모달 키보드 이벤트 처리
 */
function handleModalKeydown(e) {
    if (e.key === 'Escape') {
        closePlaylistModal();
    }
}

/**
 * 플레이리스트 모달 닫기
 */
function closePlaylistModal() {
    const modal = document.getElementById('playlist-modal');
    modal.classList.remove('active');
    document.body.style.overflow = 'auto'; // 배경 스크롤 복원
    selectedPlaylists.clear();
    currentVideoId = null;
    
    // 이벤트 리스너 제거
    document.removeEventListener('keydown', handleModalKeydown);
}

/**
 * 선택된 재생 목록에 동영상 추가 (데이터베이스 API 방식)
 */
async function addToSelectedPlaylists() {
    console.log('=== 선택된 플레이리스트에 동영상 추가 시작 ===');
    console.log('선택된 플레이리스트:', Array.from(selectedPlaylists));
    console.log('현재 비디오 ID:', currentVideoId);
    
    if (selectedPlaylists.size === 0) {
        showNotification('추가할 재생 목록을 선택해주세요.', 'error');
        return;
    }
    
    if (!currentVideoId) {
        showNotification('동영상 정보를 찾을 수 없습니다.', 'error');
        return;
    }
    
    // 동영상 정보 가져오기
    const videoInfo = currentSearchResults.find(video => video.id === currentVideoId);
    if (!videoInfo) {
        showNotification('동영상 정보를 찾을 수 없습니다.', 'error');
        return;
    }
    
    console.log('비디오 정보:', videoInfo);
    
    // 선택된 재생 목록들에 동영상 추가
    let addedCount = 0;
    let errorCount = 0;
    
    for (const playlistId of selectedPlaylists) {
        try {
            console.log(`플레이리스트 ${playlistId}에 비디오 추가 시도`);
            
            const result = await apiClient.addVideoToPlaylist(playlistId, videoInfo);
            
            if (result && result.success) {
                addedCount++;
                console.log(`플레이리스트 ${playlistId}에 비디오 추가 성공`);
            } else {
                errorCount++;
                console.error(`플레이리스트 ${playlistId}에 비디오 추가 실패:`, result);
            }
        } catch (error) {
            errorCount++;
            console.error(`플레이리스트 ${playlistId}에 비디오 추가 오류:`, error);
        }
    }
    
    // 결과 알림
    if (addedCount > 0) {
        showNotification(`${addedCount}개 재생 목록에 동영상이 추가되었습니다.`, 'success');
        // 플레이리스트 목록 새로고침
        await loadUserPlaylists();
    }
    
    if (errorCount > 0) {
        showNotification(`${errorCount}개 재생 목록 추가에 실패했습니다.`, 'error');
    }
    
    if (addedCount === 0 && errorCount === 0) {
        showNotification('이미 모든 선택된 재생 목록에 추가된 동영상입니다.', 'warning');
    }
    
    closePlaylistModal();
}

/**
 * 재생 목록에 동영상 추가
 */
async function addVideoToPlaylist(playlistName, videoId) {
    try {
        // 동영상 정보 가져오기
        const videoInfo = currentSearchResults.find(video => video.id === videoId);
        if (!videoInfo) {
            const videoDetails = await getVideoDetails(videoId);
            videoInfo = videoDetails;
        }
        
        // 재생 목록에 추가
        const playlist = userPlaylists.find(p => p.name === playlistName);
        if (playlist) {
            // 중복 확인
            const exists = playlist.videos.some(v => v.id === videoId);
            if (exists) {
                alert('이미 재생 목록에 추가된 동영상입니다.');
                return;
            }
            
            playlist.videos.push(videoInfo);
            saveUserPlaylists();
            loadUserPlaylists();
            showNotification(`${playlistName}에 동영상이 추가되었습니다.`);
        }
    } catch (error) {
        console.error('재생 목록 추가 오류:', error);
        showNotification('재생 목록 추가에 실패했습니다.', 'error');
    }
}

/**
 * 동영상 상세 정보 가져오기
 */
async function getVideoDetails(videoId) {
    const url = `${YOUTUBE_API_BASE_URL}/videos?part=snippet,contentDetails&id=${videoId}&key=${YOUTUBE_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.items.length === 0) return null;
    
    const item = data.items[0];
    return {
        id: item.id,
        title: item.snippet.title,
        description: item.snippet.description,
        thumbnail: item.snippet.thumbnails.medium.url,
        channelTitle: item.snippet.channelTitle,
        publishedAt: item.snippet.publishedAt,
        duration: item.contentDetails.duration
    };
}

/**
 * 재생 목록 생성
 */

/**
 * 사용자 재생 목록 로드
 */
async function loadUserPlaylists() {
    console.log('=== 플레이리스트 로드 시작 ===');
    console.log('apiClient:', apiClient);
    console.log('로그인 상태:', apiClient.isLoggedIn());
    console.log('userPlaylistsContainer:', userPlaylistsContainer);
    
    // userPlaylistsContainer 요소가 없으면 다시 찾기
    if (!userPlaylistsContainer) {
        console.log('userPlaylistsContainer 요소가 없음 - 다시 찾기 시도');
        userPlaylistsContainer = document.getElementById('user-playlists');
        console.log('다시 찾은 userPlaylistsContainer:', userPlaylistsContainer);
    }
    
    if (!userPlaylistsContainer) {
        console.error('userPlaylistsContainer 요소를 찾을 수 없습니다!');
        return;
    }
    
    if (!apiClient.isLoggedIn()) {
        console.log('로그인되지 않음 - 플레이리스트 플레이스홀더 표시');
        showPlaylistPlaceholder();
        return;
    }
    
    try {
        console.log('플레이리스트 API 호출 중...');
        const result = await apiClient.getPlaylists();
        console.log('=== 플레이리스트 API 응답 ===');
        console.log('응답 데이터:', result);
        
        if (result && result.success) {
            userPlaylists = result.playlists || [];
        } else {
            console.error('플레이리스트 API 오류:', result);
            userPlaylists = [];
        }
        
        console.log('=== 플레이리스트 로드 성공 ===');
        console.log('플레이리스트 데이터:', userPlaylists);
        console.log('플레이리스트 개수:', userPlaylists ? userPlaylists.length : 0);
        
        if (!userPlaylists || userPlaylists.length === 0) {
            console.log('플레이리스트가 없음 - 플레이스홀더 표시');
        showPlaylistPlaceholder();
        return;
    }
    
        console.log('플레이리스트 컨테이너 초기화');
        console.log('기존 innerHTML:', userPlaylistsContainer.innerHTML);
    userPlaylistsContainer.innerHTML = '';
    userPlaylistsContainer.classList.remove('playlist-placeholder');
    
        console.log('플레이리스트 카드 생성 시작');
        userPlaylists.forEach((playlist, index) => {
            console.log(`플레이리스트 ${index + 1}:`, playlist.name);
        const playlistCard = createPlaylistCard(playlist);
            if (playlistCard) {
        userPlaylistsContainer.appendChild(playlistCard);
                console.log(`플레이리스트 카드 ${index + 1} 추가 완료`);
            } else {
                console.error(`플레이리스트 카드 ${index + 1} 생성 실패`);
            }
        });
        
        console.log('최종 userPlaylistsContainer innerHTML:', userPlaylistsContainer.innerHTML);
        console.log('=== 플레이리스트 로드 완료 ===');
        
    } catch (error) {
        console.error('=== 플레이리스트 로드 오류 ===');
        console.error('오류 내용:', error);
        showPlaylistPlaceholder();
    }
}

/**
 * 재생 목록 카드 생성
 */
function createPlaylistCard(playlist) {
    const card = document.createElement('div');
    card.className = 'playlist-card';
    
    // 플레이리스트 클릭 시 미리보기 표시
    card.addEventListener('click', () => {
        showPlaylistPreview(playlist.id);
    });

    const header = document.createElement('div');
    header.className = 'playlist-header';
    const title = document.createElement('h3');
    title.className = 'playlist-title';
    title.textContent = playlist.name;
    const count = document.createElement('p');
    count.className = 'playlist-count';
    count.textContent = `${playlist.video_count || 0}개 동영상`;
    header.appendChild(title);
    header.appendChild(count);

    const videosWrap = document.createElement('div');
    videosWrap.className = 'playlist-videos';
    videosWrap.id = `playlist-videos-${playlist.id}`;

    if ((playlist.video_count || 0) === 0) {
        const empty = document.createElement('p');
        empty.style.cssText = 'text-align: center; color: var(--text-muted); padding: 20px;';
        empty.textContent = '아직 동영상이 없습니다.';
        videosWrap.appendChild(empty);
    } else {
        const loading = document.createElement('p');
        loading.style.cssText = 'text-align: center; color: var(--text-muted); padding: 20px;';
        loading.textContent = '동영상 로딩 중...';
        videosWrap.appendChild(loading);
        
        // 비동기로 비디오 로드
        loadPlaylistVideos(playlist.id);
    }

    // 플레이리스트 재생 버튼
    const playBtn = document.createElement('button');
    playBtn.className = 'play-playlist-btn';
    playBtn.type = 'button';
    playBtn.innerHTML = `
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="5,3 19,12 5,21"></polygon>
        </svg>
        <span>재생</span>
    `;
    playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        playPlaylist(playlist.id);
    });

    const deleteBtn = document.createElement('button');
    deleteBtn.className = 'delete-playlist';
    deleteBtn.type = 'button';
    deleteBtn.textContent = '재생 목록 삭제';
    deleteBtn.addEventListener('click', () => deletePlaylist(playlist.id));

    const buttonContainer = document.createElement('div');
    buttonContainer.className = 'playlist-buttons';
    buttonContainer.appendChild(playBtn);
    buttonContainer.appendChild(deleteBtn);

    card.appendChild(header);
    card.appendChild(videosWrap);
    card.appendChild(buttonContainer);

    return card;
}

/**
 * 재생 목록에서 동영상 제거
 */
function removeVideoFromPlaylist(playlistId, videoId) {
    const playlist = userPlaylists.find(p => p.id === playlistId);
    if (playlist) {
        playlist.videos = playlist.videos.filter(v => v.id !== videoId);
        saveUserPlaylists();
        loadUserPlaylists();
        showNotification('동영상이 제거되었습니다.');
    }
}

/**
 * 재생 목록 삭제
 */
function deletePlaylist(playlistId) {
    if (confirm('정말로 이 재생 목록을 삭제하시겠습니까?')) {
        userPlaylists = userPlaylists.filter(p => p.id !== playlistId);
        saveUserPlaylists();
        loadUserPlaylists();
        showNotification('재생 목록이 삭제되었습니다.');
    }
}

/**
 * 관련 동영상 로드
 */
async function loadRelatedVideos(videoId) {
    try {
        const query = 'ADO music';
        const results = await searchYouTube(query);
        displayRelatedVideos(results.slice(0, 6));
    } catch (error) {
        console.error('관련 동영상 로드 오류:', error);
    }
}

/**
 * 관련 동영상 표시
 */
function displayRelatedVideos(videos) {
    relatedVideosContainer.innerHTML = '';
    relatedVideosContainer.classList.remove('related-placeholder');
    
    videos.forEach(video => {
        const videoCard = createVideoCard(video);
        relatedVideosContainer.appendChild(videoCard);
    });
}

/**
 * 인기 동영상 로드
 */
async function loadPopularVideos() {
    try {
        // pick a randomized J-pop query so visitors see different videos each visit
        const query = getRandomJpopQuery();
        const results = await searchYouTube(query);
        // shuffle so the top results change on each load and slice 6
        const shuffled = shuffleArray(results);
        displayRelatedVideos(shuffled.slice(0, 6));
    } catch (error) {
        console.error('인기 동영상 로드 오류:', error);
    }
}

// Return a randomized J-pop search query (artist + j-pop keywords)
function getRandomJpopQuery() {
    const artists = [
        'Ado', 'YOASOBI', 'Official髭男dism', 'King Gnu', 'LiSA', 'Utada Hikaru', 'NiziU', 'Perfume', '米津玄師', 'Vaundy', 'Hikaru Utada'
    ];
    const keywords = ['jpop', 'J-Pop', 'JPOP', 'J pop', 'Japanese pop', 'j-pop'];
    const artist = artists[Math.floor(Math.random() * artists.length)];
    const kw = keywords[Math.floor(Math.random() * keywords.length)];
    return `${artist} ${kw}`;
}

// Fisher-Yates shuffle
function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

/**
 * 동영상 재생
 */
function playVideo(videoId) {
    console.log('playVideo 함수 호출됨, videoId:', videoId);
    currentVideoId = videoId;
    
    // embed iframe into player modal
    const playerModal = document.getElementById('player-modal');
    const playerInner = document.getElementById('player-inner');
    
    console.log('플레이어 모달 요소:', playerModal);
    console.log('플레이어 내부 요소:', playerInner);
    
    if (!playerModal) {
        console.error('플레이어 모달을 찾을 수 없습니다!');
        return;
    }
    
    if (!playerInner) {
        console.error('플레이어 내부 요소를 찾을 수 없습니다!');
        return;
    }
    
    playerInner.innerHTML = '';

    // Use modest branding & autoplay; allow fullscreen
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${videoId}?rel=0&autoplay=1&modestbranding=1`;
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
    iframe.allowFullscreen = true;
    playerInner.appendChild(iframe);
    
    console.log('iframe 생성됨, src:', iframe.src);

    // Show modal
    playerModal.classList.add('active');
    playerModal.setAttribute('aria-hidden', 'false');
    console.log('플레이어 모달 활성화됨');

    // Close handlers (overlay and button)
    const overlay = document.getElementById('player-overlay');
    const closeBtn = document.getElementById('player-close');
    const closeHandler = () => closePlayer();
    overlay.addEventListener('click', closeHandler, { once: true });
    closeBtn.addEventListener('click', closeHandler, { once: true });

    // 관련 동영상 업데이트
    loadRelatedVideos(videoId);
    
    // 플레이리스트 자동 재생 설정
    if (currentPlaylist && isAutoPlayEnabled) {
        setupAutoPlayForPlaylist(iframe);
        showPlaylistControls();
    } else {
        hidePlaylistControls();
    }
}

/**
 * 플레이리스트 컨트롤 표시
 */
function showPlaylistControls() {
    const controls = document.getElementById('playlist-controls');
    const currentTrack = document.getElementById('current-track');
    const playlistProgress = document.getElementById('playlist-progress');
    
    if (controls && currentPlaylist) {
        controls.style.display = 'flex';
        
        // 현재 곡 정보 업데이트
        const currentVideo = currentPlaylist.videos[currentPlaylistIndex];
        if (currentVideo) {
            currentTrack.textContent = currentVideo.title || '제목 없음';
            playlistProgress.textContent = `${currentPlaylistIndex + 1} / ${currentPlaylist.videos.length}`;
        }
        
        // 자동 재생 버튼 상태 업데이트
        const autoplayBtn = document.getElementById('autoplay-btn');
        if (autoplayBtn) {
            autoplayBtn.classList.toggle('disabled', !isAutoPlayEnabled);
        }
    }
}

/**
 * 플레이리스트 컨트롤 숨김
 */
function hidePlaylistControls() {
    const controls = document.getElementById('playlist-controls');
    if (controls) {
        controls.style.display = 'none';
    }
}

/**
 * 플레이리스트 자동 재생 설정
 */
function setupAutoPlayForPlaylist(iframe) {
    console.log('=== 플레이리스트 자동 재생 설정 ===');
    
    // YouTube iframe 로드 완료 후 이벤트 설정
    iframe.addEventListener('load', function() {
        console.log('YouTube iframe 로드 완료 - 자동 재생 설정');
        
        // 비디오 종료 감지를 위한 주기적 체크 (간단한 방법)
        const checkVideoEnd = setInterval(() => {
            try {
                // 실제로는 YouTube Player API를 사용해야 정확한 감지가 가능하지만,
                // 여기서는 간단한 방법으로 구현합니다.
                
                // 모달이 닫혔는지 확인
                const playerModal = document.getElementById('player-modal');
                if (!playerModal.classList.contains('active')) {
                    clearInterval(checkVideoEnd);
                    return;
                }
                
                // 플레이리스트가 여전히 활성화되어 있는지 확인
                if (!currentPlaylist || !isAutoPlayEnabled) {
                    clearInterval(checkVideoEnd);
                    return;
                }
                
            } catch (error) {
                console.log('비디오 상태 체크 중 오류:', error.message);
            }
        }, 2000); // 2초마다 체크
        
        // 테스트용: 15초 후 다음 곡 재생 (실제로는 비디오 종료 이벤트를 사용해야 함)
        setTimeout(() => {
            if (currentPlaylist && isAutoPlayEnabled) {
                console.log('자동 재생 테스트: 다음 곡 재생 시도');
                playNextVideo();
            }
        }, 15000);
    });
}

/**
 * 다음 곡 재생
 */
function playNextVideo() {
    console.log('=== 다음 곡 재생 시도 ===');
    
    if (!currentPlaylist || !currentPlaylist.videos) {
        console.log('현재 플레이리스트가 없습니다.');
        return;
    }
    
    const nextIndex = currentPlaylistIndex + 1;
    
    if (nextIndex >= currentPlaylist.videos.length) {
        console.log('플레이리스트의 마지막 곡입니다.');
        showNotification('플레이리스트의 마지막 곡입니다.', 'info');
        
        // 플레이리스트 반복 재생 옵션 (선택사항)
        if (confirm('플레이리스트를 처음부터 다시 재생하시겠습니까?')) {
            currentPlaylistIndex = 0;
            const firstVideo = currentPlaylist.videos[0];
            playVideoFromPlaylist(firstVideo.video_id, 0);
        }
        return;
    }
    
    const nextVideo = currentPlaylist.videos[nextIndex];
    console.log('다음 곡 재생:', nextVideo.title);
    
    playVideoFromPlaylist(nextVideo.video_id, nextIndex);
    showNotification(`다음 곡 재생: ${nextVideo.title}`, 'success');
}

/**
 * 이전 곡 재생
 */
function playPreviousVideo() {
    console.log('=== 이전 곡 재생 시도 ===');
    
    if (!currentPlaylist || !currentPlaylist.videos) {
        console.log('현재 플레이리스트가 없습니다.');
        return;
    }
    
    const prevIndex = currentPlaylistIndex - 1;
    
    if (prevIndex < 0) {
        console.log('플레이리스트의 첫 곡입니다.');
        showNotification('플레이리스트의 첫 곡입니다.', 'info');
        return;
    }
    
    const prevVideo = currentPlaylist.videos[prevIndex];
    console.log('이전 곡 재생:', prevVideo.title);
    
    playVideoFromPlaylist(prevVideo.video_id, prevIndex);
    showNotification(`이전 곡 재생: ${prevVideo.title}`, 'success');
}

/**
 * 자동 재생 토글
 */
function toggleAutoPlay() {
    isAutoPlayEnabled = !isAutoPlayEnabled;
    const status = isAutoPlayEnabled ? '활성화' : '비활성화';
    showNotification(`자동 재생이 ${status}되었습니다.`, 'info');
    console.log('자동 재생 상태:', isAutoPlayEnabled);
}

function closePlayer() {
    const playerModal = document.getElementById('player-modal');
    const playerInner = document.getElementById('player-inner');
    
    // 플레이리스트 상태 초기화
    currentPlaylist = null;
    currentPlaylistIndex = 0;
    
    // remove iframe to stop playback
    playerInner.innerHTML = '';
    playerModal.classList.remove('active');
    playerModal.setAttribute('aria-hidden', 'true');
}

/**
 * 사용자 재생 목록 저장
 */
function saveUserPlaylists() {
    localStorage.setItem('adoPlaylists', JSON.stringify(userPlaylists));
}

/**
 * 시간 포맷팅
 */
function formatDuration(duration) {
    const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
    if (!match) return '0:00';
    
    const hours = parseInt(match[1] || 0);
    const minutes = parseInt(match[2] || 0);
    const seconds = parseInt(match[3] || 0);
    
    if (hours > 0) {
        return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    } else {
        return `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }
}

/**
 * 검색 로딩 표시
 */
function showSearchLoading() {
    console.log('검색 로딩 상태 표시');
    searchResults.innerHTML = `
        <div class="search-loading">
            <div class="loading"></div>
            <p>YouTube에서 ADO 음악을 검색 중...</p>
        </div>
    `;
}

/**
 * 검색 플레이스홀더 표시
 */
function showSearchPlaceholder() {
    searchResults.innerHTML = `
        <div class="search-placeholder">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <circle cx="11" cy="11" r="8"></circle>
                <path d="m21 21-4.35-4.35"></path>
            </svg>
            <p>검색어를 입력하여 ADO의 음악을 찾아보세요</p>
        </div>
    `;
}

/**
 * 검색 오류 표시 (개선된 오류 메시지)
 */
function showSearchError() {
    // 오류 메시지 표시하지 않고 조용히 처리
    searchResults.innerHTML = `
        <div class="search-placeholder">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <path d="M9 18V5l12-2v13"></path>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="16" r="3"></circle>
            </svg>
            <p>검색어를 입력하여 ADO의 음악을 찾아보세요</p>
        </div>
    `;
}

/**
 * YouTube 연결 재시도
 */
function retryYouTubeConnection() {
    youtubeApiAvailable = true;
    showSearchPlaceholder();
}

/**
 * 결과 없음 표시
 */
function showNoResults() {
    console.log('검색 결과 없음 표시');
    searchResults.innerHTML = `
        <div class="search-placeholder">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <circle cx="11" cy="11" r="8"></circle>
                <path d="m21 21-4.35-4.35"></path>
            </svg>
            <p>검색 결과가 없습니다. 다른 키워드로 시도해보세요.</p>
            <button onclick="retrySearch()" class="retry-btn">다시 시도</button>
        </div>
    `;
}

/**
 * 검색 재시도
 */
function retrySearch() {
    console.log('검색 재시도');
    const query = searchInput.value.trim();
    if (query) {
        handleSearch();
    }
}

/**
 * 검색 결과 강제 표시 (디버깅용)
 */
function forceShowSearchResults() {
    console.log('=== 검색 결과 강제 표시 ===');
    console.log('searchResults 요소:', searchResults);
    console.log('현재 innerHTML:', searchResults.innerHTML);
    
    // 테스트용 검색 결과
    const testResults = [
        {
            id: 'test1',
            title: 'ADO - うっせぇわ',
            thumbnail: 'https://i.ytimg.com/vi/Qp3b-RXtz4w/hqdefault.jpg',
            channelTitle: 'Ado',
            duration: 'PT3M23S'
        },
        {
            id: 'test2', 
            title: 'ADO - 唱',
            thumbnail: 'https://i.ytimg.com/vi/pgXpM4l_MwI/hqdefault.jpg',
            channelTitle: 'Ado',
            duration: 'PT3M10S'
        }
    ];
    
    displaySearchResults(testResults);
}

/**
 * 전체 시스템 상태 확인 (디버깅용)
 */
function checkSystemStatus() {
    console.log('=== 전체 시스템 상태 확인 ===');
    console.log('1. DOM 요소들:');
    console.log('- searchInput:', searchInput);
    console.log('- searchButton:', searchButton);
    console.log('- searchResults:', searchResults);
    console.log('- userPlaylistsContainer:', userPlaylistsContainer);
    
    console.log('2. API 클라이언트:');
    console.log('- apiClient:', apiClient);
    console.log('- 로그인 상태:', apiClient.isLoggedIn());
    console.log('- 사용자 정보:', apiClient.getUserInfo());
    
    console.log('3. 전역 변수들:');
    console.log('- youtubeApiAvailable:', youtubeApiAvailable);
    console.log('- currentSearchResults:', currentSearchResults);
    console.log('- userPlaylists:', userPlaylists);
    
    console.log('4. 이벤트 리스너 테스트:');
    if (searchButton) {
        console.log('- 검색 버튼 존재함');
    } else {
        console.log('- 검색 버튼 없음!');
    }
    
    if (searchInput) {
        console.log('- 검색 입력 필드 존재함');
    } else {
        console.log('- 검색 입력 필드 없음!');
    }
    
    console.log('=== 시스템 상태 확인 완료 ===');
}

/**
 * DOM 요소 강제 재검색 (디버깅용)
 */
function forceRefreshDOMElements() {
    console.log('=== DOM 요소 강제 재검색 ===');
    initializeDOMElements();
    
    // 검색 결과 강제 표시
    if (searchResults) {
        console.log('검색 결과 강제 표시 시도');
        forceShowSearchResults();
    } else {
        console.error('searchResults 요소를 찾을 수 없어 강제 표시 불가');
    }
    
    // 플레이리스트 강제 로드
    if (userPlaylistsContainer) {
        console.log('플레이리스트 강제 로드 시도');
        loadUserPlaylists();
    } else {
        console.error('userPlaylistsContainer 요소를 찾을 수 없어 플레이리스트 로드 불가');
    }
}

/**
 * 재생 목록 플레이스홀더 표시
 */
function showPlaylistPlaceholder() {
    userPlaylistsContainer.innerHTML = `
        <div class="playlist-placeholder">
            <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                <path d="M9 18V5l12-2v13"></path>
                <circle cx="6" cy="18" r="3"></circle>
                <circle cx="18" cy="16" r="3"></circle>
            </svg>
            <p>아직 재생 목록이 없습니다. 새로 만들어보세요!</p>
        </div>
    `;
}

/**
 * 알림 표시
 */
function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = `notification ${type}`;
    notification.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        background: ${type === 'error' ? 'var(--accent-red)' : 'var(--accent-red)'};
        color: var(--text-primary);
        padding: 16px 24px;
        border-radius: 8px;
        box-shadow: var(--shadow-lg);
        z-index: 10000;
        font-weight: 500;
        transform: translateX(100%);
        transition: transform 0.3s ease;
    `;
    notification.textContent = message;
    
    document.body.appendChild(notification);
    
    // 애니메이션
    setTimeout(() => {
        notification.style.transform = 'translateX(0)';
    }, 100);
    
    // 자동 제거
    setTimeout(() => {
        notification.style.transform = 'translateX(100%)';
        setTimeout(() => {
            document.body.removeChild(notification);
        }, 300);
    }, 3000);
}

/**
 * API 쿼터 관리
 */
class APIQuotaManager {
    constructor() {
        this.requests = [];
        this.maxRequestsPerMinute = 50;
    }
    
    canMakeRequest() {
        const now = Date.now();
        this.requests = this.requests.filter(time => now - time < 60000);
        return this.requests.length < this.maxRequestsPerMinute;
    }
    
    recordRequest() {
        this.requests.push(Date.now());
    }
    
    async makeRequest(url) {
        if (!this.canMakeRequest()) {
            throw new Error('API 쿼터 한도에 도달했습니다. 잠시 후 다시 시도해주세요.');
        }
        
        this.recordRequest();
        return fetch(url);
    }
}

// API 쿼터 매니저 인스턴스
const quotaManager = new APIQuotaManager();

// YouTube API 호출을 쿼터 매니저를 통해 래핑
const originalFetch = window.fetch;
window.fetch = function(url, options) {
    if (url.includes('youtube.googleapis.com')) {
        return quotaManager.makeRequest(url, options);
    }
    return originalFetch(url, options);
};


// ========================================
// 인증 관련 함수들
// ========================================

/**
 * 인증 상태 확인
 */
async function checkAuthStatus() {
    try {
        console.log('=== 인증 상태 확인 시작 ===');
        const result = await apiClient.checkAuth();
        console.log('=== 인증 상태 결과 ===');
        console.log('결과 데이터:', result);
        console.log('성공 여부:', result.success);
        console.log('로그인 여부:', result.logged_in);
        
        if (result.success && result.logged_in) {
            console.log('=== 사용자 로그인됨 ===');
            console.log('사용자 정보:', result.user);
            updateUIForLoggedInUser(result.user);
        await loadUserPlaylists();
            await loadSupporterProfile(result.user.id); // 후원자 프로필 로드
            
            // 로그인 시 YouTube API 및 플레이리스트 기능 활성화
            console.log('=== 기능 활성화 ===');
            console.log('YouTube API 활성화');
            console.log('플레이리스트 기능 활성화');
            youtubeApiAvailable = true;
            
    } else {
            console.log('=== 사용자 로그인되지 않음 ===');
            updateUIForGuest();
        }
    } catch (error) {
        console.error('=== 인증 상태 확인 오류 ===');
        console.error('오류 내용:', error);
        updateUIForGuest();
    }
}

/**
 * 로그인된 사용자 UI 업데이트
 */
function updateUIForLoggedInUser(userInfo) {
    console.log('로그인된 사용자 UI 업데이트:', userInfo);
    
    document.getElementById('login-btn').style.display = 'none';
    document.getElementById('user-menu-toggle').style.display = 'flex';
    document.getElementById('profile-btn').style.display = 'flex'; // 프로필 버튼 표시
    document.getElementById('user-name').textContent = userInfo.username;
    
    // 로그인 시 모든 기능 활성화
    console.log('모든 기능 활성화:');
    console.log('- YouTube API 활성화');
    console.log('- 플레이리스트 API 활성화');
    console.log('- AI 추천 기능 활성화');
    
    // YouTube API 활성화
    youtubeApiAvailable = true;
    
    // 플레이리스트 기능 활성화
    if (typeof loadUserPlaylists === 'function') {
        loadUserPlaylists();
    }
}

/**
 * 게스트 사용자 UI 업데이트
 */
function updateUIForGuest() {
    document.getElementById('login-btn').style.display = 'block';
    document.getElementById('user-menu-toggle').style.display = 'none';
    document.getElementById('user-menu').style.display = 'none';
}

/**
 * 인증 모달 열기
 */
function openAuthModal() {
    const modal = document.getElementById('auth-modal');
    modal.classList.add('active');
    document.body.style.overflow = 'hidden';
    
    // ESC 키로 모달 닫기
    document.addEventListener('keydown', handleAuthModalKeydown);
    
    // 오버레이 클릭으로 모달 닫기
    const overlay = modal.querySelector('.modal-overlay');
    overlay.addEventListener('click', closeAuthModal);
}

/**
 * 인증 모달 닫기
 */
function closeAuthModal() {
    const modal = document.getElementById('auth-modal');
    modal.classList.remove('active');
    document.body.style.overflow = 'auto';
    
    // 폼 리셋
    document.getElementById('auth-form').reset();
    
    // 이벤트 리스너 제거
    document.removeEventListener('keydown', handleAuthModalKeydown);
}

/**
 * 인증 모달 키보드 이벤트 처리
 */
function handleAuthModalKeydown(e) {
    if (e.key === 'Escape') {
        closeAuthModal();
    }
}

/**
 * 인증 모드 토글 (로그인/회원가입)
 */
function toggleAuthMode() {
    isLoginMode = !isLoginMode;
    
    const title = document.getElementById('auth-modal-title');
    const submitText = document.getElementById('auth-submit-text');
    const switchText = document.getElementById('auth-switch-text');
    const switchBtn = document.getElementById('auth-switch-btn');
    const registerFields = document.getElementById('register-fields');
    
    if (isLoginMode) {
        title.textContent = '로그인';
        submitText.textContent = '로그인';
        switchText.textContent = '계정이 없으신가요?';
        switchBtn.textContent = '회원가입';
        registerFields.style.display = 'none';
    } else {
        title.textContent = '회원가입';
        submitText.textContent = '회원가입';
        switchText.textContent = '이미 계정이 있으신가요?';
        switchBtn.textContent = '로그인';
        registerFields.style.display = 'block';
    }
}

/**
 * 인증 폼 제출 처리
 */
document.getElementById('auth-form').addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const submitBtn = document.querySelector('.auth-submit-btn');
    const submitText = document.getElementById('auth-submit-text');
    
    // 버튼 비활성화
    submitBtn.disabled = true;
    submitText.textContent = isLoginMode ? '로그인 중...' : '회원가입 중...';
    
    try {
        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;
        
        let result;
        if (isLoginMode) {
            result = await apiClient.login(email, password);
        } else {
            const username = document.getElementById('username').value;
            if (!username) {
                throw new Error('사용자명을 입력해주세요.');
            }
            console.log('회원가입 시도:', { username, email });
            result = await apiClient.register(username, email, password);
            console.log('회원가입 응답:', result);
        }
        
        // 응답 데이터 검증
        if (!result) {
            throw new Error('서버 응답을 받을 수 없습니다.');
        }
        
        if (!result.success) {
            throw new Error(result.message || '알 수 없는 오류가 발생했습니다.');
        }
        
        showNotification(result.message, 'success');
        closeAuthModal();
        
        // UI 업데이트
        const userInfo = apiClient.getUserInfo();
        if (userInfo) {
        updateUIForLoggedInUser(userInfo);
        await loadUserPlaylists();
        }
        
    } catch (error) {
        showNotification(error.message, 'error');
    } finally {
        // 버튼 활성화
        submitBtn.disabled = false;
        submitText.textContent = isLoginMode ? '로그인' : '회원가입';
    }
});

/**
 * 로그아웃
 */
function logout() {
    apiClient.logout();
    updateUIForGuest();
    userPlaylists = [];
    loadUserPlaylists();
    showNotification('로그아웃되었습니다.', 'success');
}

/**
 * 사용자 메뉴 토글
 */
function toggleUserMenu() {
    const userMenu = document.getElementById('user-menu');
    const isVisible = userMenu.style.display !== 'none';
    userMenu.style.display = isVisible ? 'none' : 'block';
}

// 사용자 메뉴 외부 클릭 시 닫기
document.addEventListener('click', function(e) {
    const userMenu = document.getElementById('user-menu');
    const userMenuToggle = document.getElementById('user-menu-toggle');
    
    if (!userMenuToggle.contains(e.target) && !userMenu.contains(e.target)) {
        userMenu.style.display = 'none';
    }
});

// ========================================
// 데이터베이스 기반 재생 목록 관리
// ========================================


/**
 * 사용자 재생 목록 표시
 */
function displayUserPlaylists() {
    if (userPlaylists.length === 0) {
        showPlaylistPlaceholder();
        return;
    }
    
    userPlaylistsContainer.innerHTML = '';
    userPlaylistsContainer.classList.remove('playlist-placeholder');
    
    userPlaylists.forEach(playlist => {
        const playlistCard = createPlaylistCard(playlist);
        userPlaylistsContainer.appendChild(playlistCard);
    });
}


/**
 * 재생 목록의 동영상 로드 (오류 처리 강화)
 */
async function loadPlaylistVideos(playlistId) {
    console.log('=== 플레이리스트 비디오 로드 시작 ===');
    console.log('플레이리스트 ID:', playlistId);
    
    const container = document.getElementById(`playlist-videos-${playlistId}`);
    if (!container) {
        console.error('플레이리스트 컨테이너를 찾을 수 없습니다:', `playlist-videos-${playlistId}`);
        return;
    }
    
    try {
        console.log('API 호출 중...');
        const result = await apiClient.getPlaylistVideos(playlistId);
        console.log('API 응답:', result);
        
        if (!result || !result.success) {
            throw new Error(result?.message || '플레이리스트 비디오를 불러올 수 없습니다.');
        }
        
        const videos = result.videos || [];
        console.log('로드된 비디오 개수:', videos.length);
        
        if (videos.length === 0) {
            container.innerHTML = '';
            const empty = document.createElement('p');
            empty.style.cssText = 'text-align: center; color: var(--text-muted); padding: 20px;';
            empty.textContent = '아직 동영상이 없습니다.';
            container.appendChild(empty);
        } else {
            container.innerHTML = '';
            videos.forEach((video, index) => {
                console.log(`비디오 ${index + 1} 처리 중:`, video.title);
                
                const item = document.createElement('div');
                item.className = 'playlist-video-item';

                const thumb = document.createElement('div');
                thumb.className = 'playlist-video-thumbnail';
                thumb.style.backgroundImage = `url('${video.thumbnail || 'https://via.placeholder.com/120x90/1a1a1a/ffffff?text=No+Image'}')`;

                const info = document.createElement('div');
                info.className = 'playlist-video-info';
                const vtitle = document.createElement('div');
                vtitle.className = 'playlist-video-title';
                vtitle.textContent = video.title || '제목 없음';
                const vchannel = document.createElement('div');
                vchannel.className = 'playlist-video-channel';
                vchannel.textContent = video.channel_title || '채널 정보 없음';
                info.appendChild(vtitle);
                info.appendChild(vchannel);

                const removeBtn = document.createElement('button');
                removeBtn.className = 'remove-video';
                removeBtn.type = 'button';
                removeBtn.innerHTML = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>`;
                removeBtn.addEventListener('click', () => removeVideoFromPlaylist(playlistId, video.id));

                item.appendChild(thumb);
                item.appendChild(info);
                item.appendChild(removeBtn);
                container.appendChild(item);
            });
        }
    } catch (error) {
        console.error('재생 목록 동영상 로드 오류:', error);
        const container = document.getElementById(`playlist-videos-${playlistId}`);
        container.innerHTML = '<p style="text-align: center; color: var(--accent-red); padding: 20px;">동영상을 불러오는데 실패했습니다.</p>';
    }
}

/**
 * 재생 목록 생성 (데이터베이스 버전)
 */
async function createPlaylist() {
    console.log('createPlaylist 호출됨');
    
    if (!apiClient.isLoggedIn()) {
        console.log('로그인되지 않음');
        showNotification('로그인이 필요합니다.', 'error');
        openAuthModal();
        return;
    }
    
    const name = document.getElementById('playlist-name').value.trim();
    console.log('플레이리스트 이름:', name);
    
    if (!name) {
        alert('재생 목록 이름을 입력해주세요.');
        return;
    }
    
    try {
        console.log('플레이리스트 생성 API 호출 중...');
        const result = await apiClient.createPlaylist(name);
        console.log('플레이리스트 생성 결과:', result);
        
        if (result.success) {
        showNotification(`"${name}" 재생 목록이 생성되었습니다.`);
            document.getElementById('playlist-name').value = '';
        await loadUserPlaylists();
        } else {
            showNotification(result.message || '플레이리스트 생성에 실패했습니다.', 'error');
        }
    } catch (error) {
        console.error('플레이리스트 생성 오류:', error);
        showNotification(error.message || '플레이리스트 생성 중 오류가 발생했습니다.', 'error');
    }
}

/**
 * 재생 목록에서 동영상 제거 (데이터베이스 버전)
 */
async function removeVideoFromPlaylist(playlistId, videoId) {
    try {
        await apiClient.removeVideoFromPlaylist(playlistId, videoId);
        showNotification('동영상이 제거되었습니다.');
        await loadUserPlaylists();
    } catch (error) {
        showNotification(error.message, 'error');
    }
}

/**
 * 재생 목록 삭제 (데이터베이스 버전)
 */
async function deletePlaylist(playlistId) {
    if (confirm('정말로 이 재생 목록을 삭제하시겠습니까?')) {
        try {
            await apiClient.deletePlaylist(playlistId);
            showNotification('재생 목록이 삭제되었습니다.');
            await loadUserPlaylists();
        } catch (error) {
            showNotification(error.message, 'error');
        }
    }
}

/**
 * 선택된 재생 목록에 동영상 추가 (데이터베이스 버전)
 */
async function addToSelectedPlaylists() {
    if (!apiClient.isLoggedIn()) {
        showNotification('로그인이 필요합니다.', 'error');
        closePlaylistModal();
        openAuthModal();
        return;
    }
    
    if (selectedPlaylists.size === 0) {
        alert('추가할 재생 목록을 선택해주세요.');
        return;
    }
    
    if (!currentVideoId) {
        alert('동영상 정보를 찾을 수 없습니다.');
        return;
    }
    
    // 동영상 정보 가져오기
    const videoInfo = currentSearchResults.find(video => video.id === currentVideoId);
    if (!videoInfo) {
        alert('동영상 정보를 찾을 수 없습니다.');
        return;
    }
    
    try {
        const result = await apiClient.addVideoToMultiplePlaylists(Array.from(selectedPlaylists), videoInfo);
        showNotification(`${result.successful}개 재생 목록에 동영상이 추가되었습니다.`);
        await loadUserPlaylists();
    } catch (error) {
        showNotification(error.message, 'error');
    }
    
    closePlaylistModal();
}

console.log('ADO YouTube 통합 웹페이지가 성공적으로 로드되었습니다!');

/**
 * 고정 플레이리스트 미리보기 표시
 */
async function showPlaylistPreview(playlistId) {
    console.log('=== 플레이리스트 미리보기 표시 시작 ===');
    console.log('플레이리스트 ID:', playlistId);
    
    const previewContent = document.getElementById('floating-preview-content');
    const floatingPreview = document.getElementById('floating-playlist-preview');
    
    if (!previewContent || !floatingPreview) {
        console.error('미리보기 컨테이너를 찾을 수 없습니다.');
        return;
    }
    
    // 미리보기 패널 확장
    floatingPreview.classList.remove('collapsed');
    
    // 로딩 상태 표시
    previewContent.innerHTML = `
        <div class="floating-preview-placeholder">
            <div class="loading"></div>
            <p>플레이리스트 로딩 중...</p>
        </div>
    `;
    
    try {
        console.log('플레이리스트 비디오 API 호출 중...');
        const result = await apiClient.getPlaylistVideos(playlistId);
        console.log('API 응답:', result);
        
        if (!result || !result.success) {
            throw new Error(result?.message || '플레이리스트를 불러올 수 없습니다.');
        }
        
        const videos = result.videos || [];
        console.log('로드된 비디오 개수:', videos.length);
        
        if (videos.length === 0) {
            previewContent.innerHTML = `
                <div class="floating-preview-placeholder">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                        <path d="M9 18V5l12-2v13"></path>
                        <circle cx="6" cy="18" r="3"></circle>
                        <circle cx="18" cy="16" r="3"></circle>
                    </svg>
                    <p>이 플레이리스트에<br>곡이 없습니다</p>
                </div>
            `;
            return;
        }
        
        // 비디오 목록 표시
        previewContent.innerHTML = videos.map((video, index) => `
            <div class="floating-preview-song-item" onclick="playVideo('${video.video_id}')">
                <div class="floating-preview-song-thumbnail">
                    <img src="${video.thumbnail || 'https://via.placeholder.com/60x45/1a1a1a/ffffff?text=No+Image'}" alt="${video.title}" loading="lazy">
                </div>
                <div class="floating-preview-song-info">
                    <h4 class="floating-preview-song-title">${video.title || '제목 없음'}</h4>
                    <p class="floating-preview-song-channel">${video.channel_title || 'Unknown'}</p>
                </div>
                <span class="floating-preview-song-duration">${formatDuration(video.duration || 'PT0S')}</span>
            </div>
        `).join('');
        
        console.log('플레이리스트 미리보기 표시 완료');
        
    } catch (error) {
        console.error('플레이리스트 미리보기 오류:', error);
        previewContent.innerHTML = `
            <div class="floating-preview-placeholder">
                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1">
                    <path d="M12 2L2 7l10 5 10-5-10-5z"></path>
                    <path d="M2 17l10 5 10-5"></path>
                    <path d="M2 12l10 5 10-5"></path>
                </svg>
                <p>플레이리스트를 불러올 수 없습니다</p>
            </div>
        `;
    }
}

/**
 * 고정 미리보기 토글
 */
function toggleFloatingPreview() {
    const floatingPreview = document.getElementById('floating-playlist-preview');
    if (floatingPreview) {
        floatingPreview.classList.toggle('collapsed');
    }
}

// ========================================
// Supporter Profile 관련 함수들
// ========================================

/**
 * 후원자 프로필 로드
 */
async function loadSupporterProfile(userId) {
    try {
        console.log('=== 후원자 프로필 로드 시작 ===');
        const response = await fetch(`${apiClient.baseURL}/supporter_profile.php?action=profile&user_id=${userId}`);
        const result = await response.json();
        
        if (result.success) {
            console.log('후원자 프로필 로드 성공:', result.profile);
            supporterProfile = result.profile;
            updateSupporterProfileUI(result.profile);
        } else {
            console.error('후원자 프로필 로드 실패:', result.message);
        }
    } catch (error) {
        console.error('후원자 프로필 로드 오류:', error);
    }
}

/**
 * 후원자 프로필 UI 업데이트
 */
function updateSupporterProfileUI(profile) {
    // 프로필 기본 정보 업데이트
    document.getElementById('profile-display-name').textContent = profile.display_name || profile.username || '사용자';
    document.getElementById('profile-bio').textContent = profile.bio || 'ADO를 사랑하는 팬입니다!';
    document.getElementById('favorite-song').textContent = profile.favorite_ado_song || '아직 설정되지 않음';
    
    // 아바타 업데이트
    if (profile.avatar_url) {
        document.getElementById('profile-avatar-img').src = profile.avatar_url;
    }
    
    // 후원자 등급 배지 업데이트
    const badge = document.getElementById('supporter-badge');
    const badgeText = badge.querySelector('.badge-text');
    const badgeIcon = badge.querySelector('.badge-icon');
    
    // 등급별 아이콘과 색상 설정
    const levelConfig = {
        'fan': { icon: '⭐', text: 'ADO 팬', color: '#DC143C' },
        'supporter': { icon: '💖', text: '후원자', color: '#FF6B6B' },
        'vip': { icon: '👑', text: 'VIP 멤버', color: '#FFD700' },
        'premium': { icon: '💎', text: '프리미엄', color: '#9B59B6' }
    };
    
    const config = levelConfig[profile.supporter_level] || levelConfig['fan'];
    badgeIcon.textContent = config.icon;
    badgeText.textContent = config.text;
    badge.style.background = `linear-gradient(135deg, ${config.color}, ${config.color}88)`;
    
    // 통계 업데이트
    document.getElementById('total-playlists').textContent = profile.total_playlists_created || 0;
    document.getElementById('total-listening-time').textContent = formatListeningTime(profile.total_listening_minutes || 0);
    document.getElementById('streak-days').textContent = `${profile.streak_days || 0}일`;
}

/**
 * 감상 시간 포맷팅
 */
function formatListeningTime(minutes) {
    if (minutes < 60) {
        return `${minutes}분`;
    } else if (minutes < 1440) {
        const hours = Math.floor(minutes / 60);
        const remainingMinutes = minutes % 60;
        return `${hours}시간 ${remainingMinutes}분`;
    } else {
        const days = Math.floor(minutes / 1440);
        const remainingHours = Math.floor((minutes % 1440) / 60);
        return `${days}일 ${remainingHours}시간`;
    }
}

/**
 * 후원자 프로필 모달 열기
 */
function openSupporterProfile() {
    console.log('=== 후원자 프로필 모달 열기 ===');
    const modal = document.getElementById('supporter-profile-modal');
    if (modal) {
        // 프로필 데이터가 없으면 기본 프로필 생성
        if (!supporterProfile && apiClient.isLoggedIn()) {
            const userInfo = apiClient.getUserInfo();
            if (userInfo) {
                loadSupporterProfile(userInfo.id);
            }
        }
        
        modal.style.display = 'flex';
        setTimeout(() => {
            modal.classList.add('active');
            modal.setAttribute('aria-hidden', 'false');
        }, 10);
        
        // 탭 초기화
        switchTab('overview');
        
        // 활동 기록 로드
        loadUserActivity();
        
        // 혜택 정보 로드
        loadSupporterBenefits();
    } else {
        console.error('프로필 모달을 찾을 수 없습니다.');
    }
}

/**
 * 후원자 프로필 모달 닫기
 */
function closeSupporterProfile() {
    const modal = document.getElementById('supporter-profile-modal');
    if (modal) {
        modal.classList.remove('active');
        modal.setAttribute('aria-hidden', 'true');
        
        // 애니메이션 완료 후 완전히 숨김
        setTimeout(() => {
            modal.style.display = 'none';
        }, 300);
    }
}

/**
 * 탭 전환
 */
function switchTab(tabName) {
    // 모든 탭 버튼과 패널 비활성화
    document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(panel => panel.classList.remove('active'));
    
    // 선택된 탭 활성화
    document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
    document.getElementById(`tab-${tabName}`).classList.add('active');
}

/**
 * 사용자 활동 기록 로드
 */
async function loadUserActivity() {
    try {
        if (!supporterProfile) return;
        
        const response = await fetch(`${apiClient.baseURL}/supporter_profile.php?action=activity&user_id=${supporterProfile.user_id}&limit=20`);
        const result = await response.json();
        
        if (result.success) {
            displayUserActivity(result.activities);
        } else {
            document.getElementById('activity-list').innerHTML = '<div class="loading">활동 기록을 불러올 수 없습니다.</div>';
        }
    } catch (error) {
        console.error('활동 기록 로드 오류:', error);
        document.getElementById('activity-list').innerHTML = '<div class="loading">활동 기록을 불러올 수 없습니다.</div>';
    }
}

/**
 * 사용자 활동 기록 표시
 */
function displayUserActivity(activities) {
    const activityList = document.getElementById('activity-list');
    
    if (!activities || activities.length === 0) {
        activityList.innerHTML = '<div class="loading">아직 활동 기록이 없습니다.</div>';
        return;
    }
    
    const activityHTML = activities.map(activity => {
        const activityConfig = {
            'login': { icon: '🔐', text: '로그인' },
            'playlist_create': { icon: '🎵', text: '플레이리스트 생성' },
            'playlist_play': { icon: '▶️', text: '플레이리스트 재생' },
            'song_like': { icon: '❤️', text: '곡 좋아요' },
            'share': { icon: '📤', text: '공유' }
        };
        
        const config = activityConfig[activity.activity_type] || { icon: '📝', text: '활동' };
        const timeAgo = formatTimeAgo(activity.created_at);
        
        return `
            <div class="activity-item">
                <div class="activity-icon">${config.icon}</div>
                <div class="activity-content">
                    <h4>${config.text}</h4>
                    <p>${activity.activity_data ? JSON.parse(activity.activity_data).description || '' : ''}</p>
                </div>
                <div class="activity-time">${timeAgo}</div>
            </div>
        `;
    }).join('');
    
    activityList.innerHTML = activityHTML;
}

/**
 * 시간 포맷팅 (몇 시간 전)
 */
function formatTimeAgo(dateString) {
    const now = new Date();
    const date = new Date(dateString);
    const diffMs = now - date;
    const diffMinutes = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMinutes < 60) {
        return `${diffMinutes}분 전`;
    } else if (diffHours < 24) {
        return `${diffHours}시간 전`;
    } else {
        return `${diffDays}일 전`;
    }
}

/**
 * 후원자 혜택 정보 로드
 */
async function loadSupporterBenefits() {
    try {
        const response = await fetch(`${apiClient.baseURL}/supporter_profile.php?action=benefits`);
        const result = await response.json();
        
        if (result.success) {
            displaySupporterBenefits(result.benefits);
        } else {
            document.getElementById('benefits-list').innerHTML = '<div class="loading">혜택 정보를 불러올 수 없습니다.</div>';
        }
    } catch (error) {
        console.error('혜택 정보 로드 오류:', error);
        document.getElementById('benefits-list').innerHTML = '<div class="loading">혜택 정보를 불러올 수 없습니다.</div>';
    }
}

/**
 * 후원자 혜택 정보 표시
 */
function displaySupporterBenefits(benefits) {
    const benefitsList = document.getElementById('benefits-list');
    
    const benefitsHTML = benefits.map(benefit => {
        const features = [];
        if (benefit.max_playlists > 0) features.push(`최대 ${benefit.max_playlists}개 플레이리스트`);
        if (benefit.custom_themes) features.push('커스텀 테마');
        if (benefit.priority_support) features.push('우선 지원');
        if (benefit.exclusive_content) features.push('독점 콘텐츠');
        
        const isCurrentLevel = supporterProfile && supporterProfile.supporter_level === benefit.level;
        
        return `
            <div class="benefit-card ${isCurrentLevel ? 'current-level' : ''}">
                <div class="benefit-header">
                    <div class="benefit-badge" style="background-color: ${benefit.badge_color}">
                        ${benefit.level_name}
                    </div>
                    ${isCurrentLevel ? '<span class="current-badge">현재 등급</span>' : ''}
                </div>
                <div class="benefit-title">${benefit.level_name}</div>
                <div class="benefit-description">${benefit.description}</div>
                <ul class="benefit-features">
                    ${features.map(feature => `<li>${feature}</li>`).join('')}
                </ul>
            </div>
        `;
    }).join('');
    
    benefitsList.innerHTML = benefitsHTML;
}

/**
 * 프로필 업데이트
 */
async function updateSupporterProfile() {
    try {
        if (!supporterProfile) return;
        
        const profileData = {
            display_name: document.getElementById('edit-display-name').value,
            bio: document.getElementById('edit-bio').value,
            favorite_ado_song: document.getElementById('edit-favorite-song').value
        };
        
        const response = await fetch(`${apiClient.baseURL}/supporter_profile.php`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                action: 'update',
                user_id: supporterProfile.user_id,
                profile: profileData
            })
        });
        
        const result = await response.json();
        
        if (result.success) {
            showNotification('프로필이 업데이트되었습니다.', 'success');
            // 프로필 다시 로드
            await loadSupporterProfile(supporterProfile.user_id);
            switchTab('overview');
        } else {
            showNotification('프로필 업데이트 실패: ' + result.message, 'error');
        }
    } catch (error) {
        console.error('프로필 업데이트 오류:', error);
        showNotification('프로필 업데이트 중 오류가 발생했습니다.', 'error');
    }
}

/**
 * 활동 로그 기록
 */
async function logUserActivity(activityType, activityData = null) {
    try {
        if (!supporterProfile) return;
        
        await fetch(`${apiClient.baseURL}/supporter_profile.php`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                action: 'log',
                user_id: supporterProfile.user_id,
                activity_type: activityType,
                activity_data: activityData
            })
        });
    } catch (error) {
        console.error('활동 로그 기록 오류:', error);
    }
}

/**
 * Supporter Profile 이벤트 리스너 설정
 */
function setupSupporterProfileEventListeners() {
    // 프로필 모달 닫기 버튼
    const closeBtn = document.getElementById('supporter-profile-close');
    if (closeBtn) {
        closeBtn.addEventListener('click', closeSupporterProfile);
    }
    
    // 프로필 모달 오버레이 클릭
    const overlay = document.getElementById('supporter-profile-overlay');
    if (overlay) {
        overlay.addEventListener('click', closeSupporterProfile);
    }
    
    // 탭 버튼들
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', function() {
            const tabName = this.getAttribute('data-tab');
            switchTab(tabName);
        });
    });
    
    // 프로필 저장 버튼
    const saveBtn = document.getElementById('save-profile');
    if (saveBtn) {
        saveBtn.addEventListener('click', updateSupporterProfile);
    }
    
    // 취소 버튼
    const cancelBtn = document.getElementById('cancel-edit');
    if (cancelBtn) {
        cancelBtn.addEventListener('click', function() {
            switchTab('overview');
        });
    }
    
    // 아바타 업로드 버튼
    const avatarUploadBtn = document.getElementById('avatar-upload-btn');
    const avatarUpload = document.getElementById('avatar-upload');
    if (avatarUploadBtn && avatarUpload) {
        avatarUploadBtn.addEventListener('click', function() {
            avatarUpload.click();
        });
        
        avatarUpload.addEventListener('change', function(e) {
            const file = e.target.files[0];
            if (file) {
                // 파일 업로드 처리 (실제 구현에서는 서버로 업로드)
                const reader = new FileReader();
                reader.onload = function(e) {
                    document.getElementById('profile-avatar-img').src = e.target.result;
                };
                reader.readAsDataURL(file);
            }
        });
    }
}

/**
 * 고정 미리보기 초기화
 */
function initializeFloatingPreview() {
    const toggleBtn = document.getElementById('toggle-preview');
    const floatingPreview = document.getElementById('floating-playlist-preview');
    
    if (toggleBtn) {
        toggleBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            toggleFloatingPreview();
        });
    }
    
    if (floatingPreview) {
        // 접힌 상태에서 클릭 시 확장
        floatingPreview.addEventListener('click', (e) => {
            if (floatingPreview.classList.contains('collapsed')) {
                floatingPreview.classList.remove('collapsed');
            }
        });
    }
}
