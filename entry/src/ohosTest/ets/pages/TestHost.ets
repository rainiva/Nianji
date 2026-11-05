@Entry
@Component
struct TestHost {
  build() {
    Column() {
      Text('念迹设备测试').fontSize(16).fontColor('#333333')
    }.width('100%').height('100%').justifyContent(FlexAlign.Center).backgroundColor('#FFFFFF')
  }
}
