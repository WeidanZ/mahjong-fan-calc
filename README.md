# 国标麻将拍照算番 (`mahjong-fan-calc`)

极简移动端国标麻将（MCR 81番）拍照算番 Web App：

- **离线拍照识牌**：基于 `onnxruntime-web` 在浏览器本地运行 YOLOv11n 麻将牌识别模型（首次加载约 10MB，之后缓存在浏览器离线可用）。
- **国标 81 番引擎**：完整支持国标麻将 81 个番种及不重复、不拆移、不得相同、套算一次、就高不就低五大算番原则与 8 番起和判定。
- **快速微调**：支持点击单张牌替换、删除、设置和牌张、添加吃/碰/明杠/暗杠副露，以及勾选自摸/点炮、圈风/门风、花牌与特殊和牌条件。

## 本地开发

```bash
npm install
npm run dev
npm test
npm run build
```

## 开源致谢

- 麻将牌识别模型来自 [mikemazzetti/mahjong-ar](https://github.com/mikemazzetti/mahjong-ar)（`web/public/models/tiles.onnx`）。
