import { File } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { PHOTO_MAX_SIDE, PHOTO_QUALITY } from '../config';

// Opens the camera or the photo library. Returns { uri } of a small JPG, null if cancelled, or 'denied'.
export async function pickPhoto(fromCamera) {
  if (fromCamera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) return 'denied';
  const options = { mediaTypes: ['images'], quality: 1 };
  const r = fromCamera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (r.canceled) return null;
  const { uri, width, height } = r.assets[0];
  const job = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > PHOTO_MAX_SIDE) job.resize(width >= height ? { width: PHOTO_MAX_SIDE } : { height: PHOTO_MAX_SIDE });
  const saved = await (await job.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: PHOTO_QUALITY });
  return { uri: saved.uri };
}

// Expo's fetch accepts a File here, not the older { uri, name, type } object.
export const photoFile = (photo) => new File(photo.uri);
