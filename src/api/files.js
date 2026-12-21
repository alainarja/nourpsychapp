// Picking, uploading and opening files (license documents, marketplace files).
//
//   const file = await pickAndUpload('verification');  // null if the user cancelled
//   await openFile(file.id);                             // opens a short-lived link in the browser / PDF viewer
//
// Upload = ask the API for a ticket (it checks type and size), then send the bytes to the ticket's URL.
import * as DocumentPicker from 'expo-document-picker';
import { Linking, Platform } from 'react-native';
import { api, ApiError } from './client';

export const MAX_FILE_MB = 4;
const TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const EXT_TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

const typeOf = (asset) => {
  const t = asset.mimeType?.toLowerCase();
  if (t && TYPES.includes(t)) return t;
  return EXT_TYPES[asset.name?.split('.').pop()?.toLowerCase()] ?? t ?? 'application/octet-stream';
};

// Returns the picked asset, or null when cancelled.
export async function pickFile() {
  const res = await DocumentPicker.getDocumentAsync({ type: TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.length) return null;
  return res.assets[0];
}

export async function uploadAsset(purpose, asset) {
  const contentType = typeOf(asset);
  if (!TYPES.includes(contentType)) throw new ApiError(400, 'Upload a PDF or an image (JPG, PNG, WebP or HEIC).');
  if ((asset.size ?? 0) > MAX_FILE_MB * 1024 * 1024) throw new ApiError(400, `This file is too large. The limit is ${MAX_FILE_MB} MB.`);
  // The picked file's bytes: the web gives a File; on phones the cached copy is read into a Blob.
  const body = Platform.OS === 'web' && asset.file ? asset.file : await (await fetch(asset.uri)).blob();
  const size = asset.size ?? body.size ?? 0;
  if (size > MAX_FILE_MB * 1024 * 1024) throw new ApiError(400, `This file is too large. The limit is ${MAX_FILE_MB} MB.`);

  const ticket = await api('POST', '/uploads', { purpose, name: asset.name || 'file', contentType, size: Math.max(1, size) });
  // The ticket says where to send the bytes; today that's our API (with the sign-in).
  return api(ticket.upload.method, ticket.upload.url, body, { auth: ticket.upload.auth, raw: { contentType } });
}

// Pick a file and upload it. Resolves to the file record ({ id, name, size, … }) or null if cancelled.
export async function pickAndUpload(purpose) {
  const asset = await pickFile();
  return asset ? uploadAsset(purpose, asset) : null;
}

// Opens a file the user may read (their own, or a product they bought).
export async function openFile(fileId) {
  const { url } = await api('GET', `/files/${encodeURIComponent(fileId)}/link`);
  if (Platform.OS === 'web') globalThis.open?.(url, '_blank');
  else await Linking.openURL(url);
}

export const fileSizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
