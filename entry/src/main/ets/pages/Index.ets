@Entry
@Component
struct Index {
  build() {
    Column() {
      Text($r('app.string.app_name')).fontSize(30)
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .backgroundColor($r('app.color.page_background'))
  }
}
