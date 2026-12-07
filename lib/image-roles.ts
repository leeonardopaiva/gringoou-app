/**
 * Papel de cada imagem enviada pelo usuário. Todo campo de envio (CloudinaryImageField, ImageGalleryField,
 * ImageEditMenu) mostra um selo com o nome do papel, para o usuário saber o que está trocando.
 */
export type ImageRole = 'cover' | 'gallery' | 'avatar' | 'logo' | 'adPhoto' | 'banner' | 'postPhoto' | 'newsImage' | 'groupAvatar';
