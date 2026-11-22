import { image } from '@kit.ImageKit';
import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';
import { FEEDBACK_LIMITS, FeedbackShot, fitWithin, PixelSize } from '../presentation/Feedback';

/** 把相册里选中的图片缩到长边上限以内，编码为 JPEG。读不出或解码失败时抛错，由页面提示换一张。 */
export async function compressShot(uri: string): Promise<FeedbackShot> {
  const file = fileIo.openSync(uri, fileIo.OpenMode.READ_ONLY);
  try {
    const source = image.createImageSource(file.fd);
    try {
      const info = await source.getImageInfo();
      const size: PixelSize = fitWithin(info.size.width, info.size.height, FEEDBACK_LIMITS.shotLongEdge);
      const pixels = await source.createPixelMap({ desiredSize: { width: size.width, height: size.height } });
      try {
        const packer = image.createImagePacker();
        try {
          const data: ArrayBuffer = await packer.packToData(pixels, { format: 'image/jpeg', quality: FEEDBACK_LIMITS.shotQuality });
          return { bytes: data.byteLength, base64: new util.Base64Helper().encodeToStringSync(new Uint8Array(data)) };
        } finally {
          await packer.release();
        }
      } finally {
        await pixels.release();
      }
    } finally {
      await source.release();
    }
  } finally {
    fileIo.closeSync(file);
  }
}
