export const isEnabled = () => false;
export const isUnlocked = () => true;
export const canPersist = async () => true;
export const noteLooksEncrypted = () => false;
export const noteHoldsPlaintext = () => false;
export const isLegacy = () => false;
export const syncDescriptor = () => null;
export const validDescriptor = () => false;
export const encryptNote = async n => n;
export const decryptNote = async n => n;
export const compareDescriptor = () => 0, descriptorUsesCurrentKey = async () => false, descriptorTrusted = async () => false,
  installDescriptor = async () => {}, reclaim = async () => {}, setPending = () => {}, markStrict = () => {};
export const ctx = (...a) => a.join(':');
export const isEnvelope = () => false;
