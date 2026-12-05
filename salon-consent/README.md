# 시술 동의서 (전자서명 · PDF) — 헤엄 무료 배포

미용실 원장님·디자이너가 **태블릿/스마트폰에서 바로 고객에게 받고 PDF로 보관·전달**하는 웹페이지입니다.
원본 종이 양식(`시술동의서_헤엄버전.pdf`)의 문구·항목 1~8번·법적 고지 각주를 그대로 옮기고, 입력·체크·서명·PDF 저장을 더했습니다.

- 공개 주소(GitHub Pages): https://djaeogus321-del.github.io/heyum-blog-releases/salon-consent/
- 공개 주소(Cloudflare Pages): https://haireom-consent.pages.dev/
- 서버·DB 없음. 입력값과 서명은 브라우저 안에서만 처리되고 저장되지 않습니다.

## 파일

| 파일 | 설명 |
|---|---|
| `index.html` | 화면·동의서 본문 마크업 |
| `style.css` | 화면 테마 + PDF/인쇄용 A4 레이아웃 |
| `app.js` | 입력·체크·서명패드·PDF 생성·인쇄 |
| `jspdf.umd.min.js` | 로컬 번들 (외부 CDN 요청 없음) |
| `html2canvas.min.js` | 로컬 번들 (외부 CDN 요청 없음) |

## 쓰는 법

1. 상단 **매장 기본 설정 & 전용 링크 복사** → 매장명·담당 디자이너 입력 → **우리 매장 전용 링크 복사**
   (`?shop=...&designer=...` 가 붙은 링크가 복사됩니다. 태블릿 즐겨찾기에 저장해 두면 열 때 자동 입력)
2. 빈칸을 눌러 입력 (기본 정보 표 / 1~4번 / 8번 성명)
3. 체크 항목은 네모를 눌러 체크, 7번은 `동의함 / 동의하지 않음` 중 택1
4. 8번에서 고객 서명(필수)·디자이너 서명(선택) → **PDF로 저장**
5. 완료 화면에서 `PDF 다시 저장` / `새 창에서 열기` / `인쇄로 저장`, 다음 고객은 `다음 고객 받기`

- 저장 파일 이름: `<매장명>_시술동의서_<고객명>.pdf` (A4 1쪽)
- 고객 서명이 없으면 저장되지 않고, 6번 동의 확인·3번 선택이 비어 있으면 확인창이 뜹니다.
- 카카오톡 안에서 열면 상단에 "다른 브라우저로 열기" 안내 배너가 표시됩니다.

## 고칠 때 (재배포)

- **GitHub Pages**: 이 폴더를 `djaeogus321-del/heyum-blog-releases` 의 `salon-consent/` 로 push → 자동 배포. `index.html`의 `style.css?v=`, `app.js?v=` 값을 올리면 캐시가 갱신됩니다.
- **Cloudflare Pages**: `index.html index.html style.css app.js jspdf.umd.min.js html2canvas.min.js` 5개 파일을 zip으로 묶어 Direct Upload (프로젝트 `haireom-consent`).

## 확인된 테스트 (2026-12-05)

- 라이브 URL에서 URL 파라미터 자동 입력, 전용 링크 복사, 인라인 입력, 체크·라디오 택1, 서명 패드 드로잉
- PDF 생성: A4 1쪽, 체크 표시(☑/☐)·입력값·서명 이미지·서명 완료 시각 포함, 파일명 규칙 확인
- 인쇄로 저장: A4 1쪽 벡터 PDF 생성 확인
- 예시 PDF: `sample/sample-시술동의서.pdf` (라이브 페이지에서 실제로 생성한 결과)
