# 🎵 ADO 팬페이지 - 데이터베이스 통합 버전

ADO의 음악을 검색하고 개인 재생 목록을 관리할 수 있는 현대적인 웹 애플리케이션입니다.

## ✨ 주요 기능

### 🔐 사용자 인증 시스템
- **회원가입/로그인**: JWT 기반 인증
- **개인 프로필**: 사용자별 재생 목록 관리
- **보안**: bcrypt를 통한 비밀번호 해시화

### 🎶 음악 관리
- **YouTube API 연동**: 실시간 음악 검색
- **개인 재생 목록**: 무제한 재생 목록 생성
- **체크박스 선택**: 여러 재생 목록에 동시 추가
- **동영상 관리**: 재생 목록에서 동영상 추가/제거

### 🎨 현대적인 UI/UX
- **ADO 공식 디자인**: Universal Music Japan 스타일 모방
- **반응형 디자인**: 모바일/태블릿/데스크톱 지원
- **애니메이션 효과**: 부드러운 전환과 호버 효과
- **다크 테마**: 눈에 편한 어두운 색상 팔레트

### 📊 데이터베이스 기능
- **SQLite 데이터베이스**: 경량화된 로컬 데이터베이스
- **관계형 데이터**: 사용자, 재생 목록, 동영상 간 관계 설정
- **데이터 영속성**: 브라우저 새로고침 후에도 데이터 유지
- **마이그레이션**: 기존 localStorage 데이터 자동 이전

## 🚀 설치 및 실행

### 1. 의존성 설치
```bash
npm install
```

### 2. 환경 변수 설정
```bash
cp env.example .env
```

`.env` 파일을 편집하여 필요한 설정을 조정하세요:
```env
PORT=3000
JWT_SECRET=your-secret-key-here
YOUTUBE_API_KEY=your-youtube-api-key
```

### 3. 데이터베이스 초기화
```bash
npm run init-db
```

### 4. 서버 실행
```bash
# 개발 모드
npm run dev

# 프로덕션 모드
npm start
```

### 5. 웹페이지 접속
브라우저에서 `http://localhost:3000`으로 접속하세요.

## 🗄️ 데이터베이스 구조

### 테이블 구조
- **users**: 사용자 정보 (id, username, email, password)
- **playlists**: 재생 목록 (id, user_id, name, description, is_public)
- **videos**: 동영상 정보 (id, title, thumbnail, channel_title, duration)
- **playlist_videos**: 재생 목록-동영상 연결 (playlist_id, video_id)
- **playlist_likes**: 재생 목록 좋아요 (playlist_id, user_id)
- **comments**: 댓글 (playlist_id, user_id, content)
- **user_follows**: 사용자 팔로우 (follower_id, following_id)

## 🔧 API 엔드포인트

### 인증 API
- `POST /api/auth/register` - 회원가입
- `POST /api/auth/login` - 로그인

### 재생 목록 API
- `GET /api/playlists` - 사용자 재생 목록 조회
- `POST /api/playlists` - 재생 목록 생성
- `POST /api/playlists/:id/videos` - 동영상 추가
- `GET /api/playlists/:id/videos` - 재생 목록 동영상 조회
- `DELETE /api/playlists/:id/videos/:videoId` - 동영상 제거
- `DELETE /api/playlists/:id` - 재생 목록 삭제

### 공개 API
- `GET /api/public/playlists` - 공개 재생 목록 조회
- `GET /api/public/playlists/:id` - 공개 재생 목록 상세

### 통계 API
- `GET /api/stats/user` - 사용자 통계
- `GET /api/stats/popular-videos` - 인기 동영상

## 🎯 사용 방법

### 1. 회원가입/로그인
- 우측 상단의 "로그인" 버튼 클릭
- 회원가입 또는 로그인 진행

### 2. 음악 검색
- "MUSIC SEARCH" 섹션에서 원하는 키워드 입력
- YouTube API를 통한 실시간 검색 결과 확인

### 3. 재생 목록 관리
- "MY PLAYLIST" 섹션에서 새 재생 목록 생성
- 검색 결과에서 "재생 목록에 추가" 버튼 클릭
- 체크박스로 여러 재생 목록에 동시 추가 가능

### 4. 재생 목록 편집
- 재생 목록에서 동영상 제거
- 재생 목록 삭제
- 동영상 재생 (YouTube로 이동)

## 🔮 향후 개선 계획

### 단기 계획
- [ ] 공개 재생 목록 기능
- [ ] 재생 목록 좋아요/댓글 시스템
- [ ] 사용자 팔로우 기능
- [ ] 재생 목록 공유 기능

### 중기 계획
- [ ] AI 기반 음악 추천
- [ ] 재생 목록 통계 및 분석
- [ ] 소셜 로그인 (Google, GitHub)
- [ ] 모바일 앱 개발

### 장기 계획
- [ ] 실시간 채팅 기능
- [ ] 음악 스트리밍 통합
- [ ] 다국어 지원
- [ ] PWA (Progressive Web App) 지원

## 🛠️ 기술 스택

### 프론트엔드
- **HTML5**: 시맨틱 마크업
- **CSS3**: Flexbox, Grid, 애니메이션
- **JavaScript (ES6+)**: 모던 JavaScript 기능
- **YouTube Data API v3**: 음악 검색

### 백엔드
- **Node.js**: 서버 런타임
- **Express.js**: 웹 프레임워크
- **SQLite3**: 데이터베이스
- **JWT**: 인증 토큰
- **bcryptjs**: 비밀번호 해시화

### 보안
- **Helmet**: 보안 헤더
- **CORS**: 크로스 오리진 요청
- **Rate Limiting**: API 요청 제한
- **Input Validation**: 입력 데이터 검증

## 📝 라이선스

MIT License - 자유롭게 사용, 수정, 배포 가능합니다.

## 🤝 기여하기

1. Fork the Project
2. Create your Feature Branch (`git checkout -b feature/AmazingFeature`)
3. Commit your Changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the Branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📞 문의

프로젝트에 대한 문의사항이 있으시면 이슈를 생성해주세요.

---

**ADO 팬페이지** - 일본의 우타이테 ADO의 음악을 사랑하는 모든 분들을 위한 공간입니다. 🎵✨
