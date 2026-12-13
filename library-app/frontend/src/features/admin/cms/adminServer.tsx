import { Text } from 'react-native';
import { APP_CONFIG } from '../../../config/env';
import { EDITION } from '../../../config/edition';

/**
 * Publishing, validation on the server, imports and pack tools run on the paid cloud API (full edition) or on the
 * admin tool on the library computer (free edition, EXPO_PUBLIC_ADMIN_LOCAL=true). In the deployed free app only
 * drafts can be written (Firestore rules allow them), so those server-backed actions are hidden.
 */
export function adminServerAvailable(): boolean {
  return EDITION === 'full' || APP_CONFIG.ADMIN_LOCAL === true;
}

export function AdminServerNote() {
  return (
    <Text testID="admin-tool-note" className="text-xs text-amber-700 mb-3">
      Drafts are saved here. To publish, import or change packs, use the admin tool on the library computer.
    </Text>
  );
}
