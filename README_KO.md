# 나무위키 스타일 개인 위키

GitHub Pages(무료 정적 호스팅) + Supabase(무료 데이터베이스/인증) 구성입니다.

## 구현된 기능
- 공개 문서 열람, 문서 목록 및 검색
- 이메일 회원가입/로그인
- 문서 생성 및 생성자 본인만 편집
- 권한은 Supabase Row Level Security(RLS) 정책으로 서버 측 강제
- `[[문서명]]`, `[[문서명|표시 문구]]` 내부 링크
- `'''굵게'''`, `''기울임''`, `== 제목 ==`, `* 목록` 등 일부 나무위키식 문법
- 모바일 화면 대응

> 나무위키의 전체 문법을 구현한 것은 아닙니다. 표/각주/틀/분류/리다이렉트/토론/문서 역사 등은 별도 개발이 필요합니다.

## 1. Supabase 설정
1. https://supabase.com 에서 가입 후 새 프로젝트를 만듭니다.
2. 프로젝트의 SQL Editor에서 `supabase/schema.sql` 전체를 실행합니다.
3. Project Settings → API에서 Project URL과 anon/public key를 확인합니다.
4. `.env.example`을 복사해 `.env`로 이름을 바꾸고 다음 값을 채웁니다.

```env
VITE_SUPABASE_URL=https://프로젝트ID.supabase.co
VITE_SUPABASE_ANON_KEY=anon_public_key
```

anon/public key는 브라우저에 공개되는 키입니다. RLS 정책을 반드시 유지하세요. `service_role` 키는 절대 프론트엔드에 넣지 마세요.

5. Authentication → URL Configuration에서 허용 URL을 추가합니다.
   - `http://localhost:5173`
   - `https://사용자명.github.io/저장소명/`

## 2. 로컬 실행
Node.js LTS 설치 후 프로젝트 폴더 터미널에서:

```bash
npm install
npm run dev
```

터미널에 표시되는 `http://localhost:5173`로 접속합니다.

## 3. GitHub Pages 배포
1. GitHub에서 새 Public 저장소를 만듭니다.
2. 프로젝트 파일을 저장소에 업로드합니다.
3. Settings → Pages → Build and deployment의 Source를 GitHub Actions로 설정합니다.
4. 이 프로젝트의 `.github/workflows/deploy.yml` 파일도 저장소에 포함합니다.
5. Settings → Secrets and variables → Actions에 아래 Repository secrets를 등록합니다.
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
6. `main` 브랜치에 push하면 자동 배포됩니다.

저장소 이름이 `username.github.io`가 아니라면 `vite.config.js`의 `base`를 `"/저장소명/"`으로 변경하세요. 예를 들어 저장소명이 `my-wiki`라면 `base: "/my-wiki/"`입니다.

## 4. 권한 규칙
- 링크를 가진 누구나 문서를 읽을 수 있습니다.
- 로그인한 사용자만 문서를 생성할 수 있습니다.
- 생성자 계정만 해당 문서를 수정하거나 삭제할 수 있습니다.
- 화면의 편집 버튼뿐 아니라 DB의 RLS 정책으로도 수정 권한을 검사합니다.

## 참고 및 제한
- 무료 플랜에도 서비스별 사용량/용량 제한이 있으며 정책은 변경될 수 있습니다.
- 문서 제목은 중복될 수 없고 내부 링크는 제목을 기준으로 연결됩니다.
- 문서 역사/이전 버전 복구, 이미지 업로드, 관리자 권한, 문서 이동 기능은 아직 없습니다.
