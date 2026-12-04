# 상품 사진 넣는 곳

상품 사진 파일을 이 폴더에 올리고, `../index.html` 의 `PRODUCTS` 배열에서 `image` 값만 바꾸면 바로 적용됩니다.

예시)

```js
{ id: 'table',     image: 'images/table.jpg', ... }
{ id: 'mat-round', image: 'images/mat.jpg',   ... }
{ id: 'salon-kit', image: 'images/kit.jpg',   ... }
```

- 권장 크기 : 가로 800~1200px, 비율 4:3 (세로로 길면 위아래가 잘립니다)
- 파일명은 영문 소문자·숫자·하이픈을 권장합니다 (예: `mat-ivory.jpg`)
- `image` 가 비어 있으면 기본 일러스트가 표시됩니다.
