'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ImageCropper, type ImageCropperHandle } from '@/components/ui/ImageCropper';
import { Badge } from '@/components/ui/Badge';
import { Modal } from '@/components/ui/Modal';
import type { ImageRole } from '@/lib/image-roles';
import { ImagePlus, LoaderCircle, Pencil, Trash2 } from 'lucide-react';
import { cloudinaryConfig, getCloudinaryFolderPath, isCloudinaryEnabled, type CloudinaryFolder } from '@/lib/cloudinary';
import { isValidHttpUrl } from '@/lib/url';
import FieldErrorMessage from './FieldErrorMessage';
import { getUserErrorMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type CloudinaryUploadResponse = {
  secure_url?: string;
  error?: {
    message?: string;
  };
};

type CloudinaryImageFieldProps = {
  value?: string;
  imageUrl?: string;
  onChange: (value: string) => void;
  folder: CloudinaryFolder;
  width?: React.CSSProperties['width'];
  height?: React.CSSProperties['height'];
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
  error?: string | null;
  onClearError?: () => void;
  /** Se informado (largura/altura), permite ao usuário enquadrar a imagem antes de enviar. */
  cropAspect?: number;
  /** Título visível acima do campo (ex.: "Capa"). */
  label?: string;
  /** Papel da imagem (capa, galeria, foto de perfil…): aparece como selo sobre a área de envio. */
  role: ImageRole;
};

const CloudinaryImageField: React.FC<CloudinaryImageFieldProps> = ({
  value,
  imageUrl,
  onChange,
  folder,
  width = '100%',
  height = 160,
  hint,
  disabled = false,
  error,
  onClearError,
  cropAspect,
  label,
  role,
}) => {
  const { tx } = useLanguage();
  const roleLabels: Record<ImageRole, string> = {
    cover: tx('Capa'),
    gallery: tx('Galeria'),
    avatar: tx('Foto de perfil'),
    logo: tx('Logo'),
    adPhoto: tx('Foto do anúncio'),
    banner: tx('Banner'),
    postPhoto: tx('Foto da publicação'),
    newsImage: tx('Imagem da notícia'),
    groupAvatar: tx('Avatar do grupo'),
  };
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const currentImageUrl = imageUrl ?? value ?? '';
  const cropperRef = useRef<ImageCropperHandle>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [pendingPreview, setPendingPreview] = useState<string | null>(null);

  const openFilePicker = () => {
    if (!isCloudinaryEnabled || disabled || uploading) {
      return;
    }

    fileInputRef.current?.click();
  };

  useEffect(() => {
    if (!pendingFile) {
      setPendingPreview(null);
      return;
    }
    const url = URL.createObjectURL(pendingFile);
    setPendingPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [pendingFile]);

  /** Valida o arquivo; com `cropAspect`, abre o enquadramento antes de enviar. */
  const selectFile = (file?: File) => {
    if (!file || !isCloudinaryEnabled || disabled) {
      return;
    }

    const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
    if (!acceptedTypes.has(file.type)) {
      setUploadError('Use uma imagem JPG, PNG ou WebP.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setUploadError('A imagem deve ter no máximo 10 MB.');
      return;
    }

    setUploadError(null);
    if (cropAspect) {
      setPendingFile(file);
      return;
    }
    void uploadFile(file);
  };

  const confirmCrop = async () => {
    if (!pendingFile) return;
    try {
      const blob = await cropperRef.current?.crop();
      const file = blob ? new File([blob], 'recorte.jpg', { type: 'image/jpeg' }) : pendingFile;
      setPendingFile(null);
      await uploadFile(file);
    } catch (cropFailure) {
      setPendingFile(null);
      setUploadError(getUserErrorMessage(cropFailure, 'Não foi possível processar a imagem.'));
    }
  };

  const uploadFile = async (file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('upload_preset', cloudinaryConfig.uploadPreset);
    formData.append('folder', getCloudinaryFolderPath(folder));

    setUploading(true);
    setUploadError(null);

    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudinaryConfig.cloudName)}/image/upload`,
        {
          method: 'POST',
          body: formData,
        },
      );
      const result = (await response.json()) as CloudinaryUploadResponse;

      if (!response.ok || !result.secure_url) {
        throw new Error(result.error?.message || 'Não foi possível enviar a imagem.');
      }

      onClearError?.();
      onChange(result.secure_url);
    } catch (uploadFailure) {
      setUploadError(
        getUserErrorMessage(uploadFailure, 'Não foi possível enviar a imagem.'),
      );
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    selectFile(event.target.files?.[0]);
    event.target.value = '';
  };

  return (
    <div className="space-y-2">
      {label ? <p className="px-1 text-sm font-bold text-foreground">{label}</p> : null}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={handleFileChange}
        disabled={!isCloudinaryEnabled || disabled || uploading}
      />
      <div className="space-y-2">
        <div className="relative max-w-full" style={{ width, height }}>
        <button
          type="button"
          onClick={openFilePicker}
          disabled={!isCloudinaryEnabled || disabled || uploading}
          aria-label={currentImageUrl ? tx('Alterar imagem') : tx('Selecionar imagem')}
          aria-busy={uploading}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!disabled && !uploading) setDragging(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            selectFile(event.dataTransfer.files?.[0]);
          }}
          className={`group relative block h-full w-full max-w-full cursor-pointer overflow-hidden rounded-2xl border bg-slate-50 text-slate-600 outline-none transition focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${currentImageUrl ? 'border-slate-200' : 'border-dashed'} ${dragging ? 'border-brand-400 bg-brand-50' : currentImageUrl ? '' : 'border-slate-300 hover:border-brand-300'}`}
        >
          {currentImageUrl && isValidHttpUrl(currentImageUrl) ? (
            <img
              src={currentImageUrl}
              alt={tx('Imagem atual')}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="flex h-full w-full flex-col items-center justify-center gap-2 px-4 text-sm font-bold">
              <ImagePlus size={24} />
              {tx('Escolher imagem')}
            </span>
          )}

          <Badge tone="neutro" className="absolute left-2 top-2 px-2.5 py-1 text-[11px] font-bold normal-case tracking-normal shadow-sm">{roleLabels[role]}</Badge>

          {uploading ? (
            <span className="absolute bottom-2 right-2 flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm">
              <LoaderCircle size={14} className="animate-spin" />
              {tx('Enviando...')}
            </span>
          ) : null}
        </button>

        {currentImageUrl && !uploading ? (
          // Ações sobre a imagem: Alterar e, ao lado, a lixeira (remover). Fora do botão da imagem (sem botão dentro de botão).
          <div className="absolute bottom-2 right-2 flex items-center gap-1.5">
            <button
              type="button"
              onClick={openFilePicker}
              disabled={!isCloudinaryEnabled || disabled}
              className="flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm transition hover:bg-black/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300 disabled:opacity-60"
            >
              <Pencil size={14} aria-hidden="true" />
              {tx('Alterar')}
            </button>
            {!disabled ? (
              <button
                type="button"
                onClick={() => onChange('')}
                aria-label={tx('Remover imagem')}
                title={tx('Remover imagem')}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur-sm transition hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ) : null}
        </div>

        <FieldErrorMessage message={error} />
      </div>
      <FieldErrorMessage message={uploadError} />
      {cropAspect ? (
        <Modal
          open={Boolean(pendingFile && pendingPreview)}
          onClose={() => setPendingFile(null)}
          title={tx('Posicionar imagem')}
          description={tx('Arraste para enquadrar e use o zoom para ajustar.')}
          footer={
            <>
              <Button variant="secondary" onClick={() => setPendingFile(null)}>{tx('Cancelar')}</Button>
              <Button onClick={() => void confirmCrop()}>{tx('Usar imagem')}</Button>
            </>
          }
        >
          {pendingPreview ? <ImageCropper ref={cropperRef} src={pendingPreview} aspect={cropAspect} outputWidth={1600} /> : null}
        </Modal>
      ) : null}
      <p className="px-1 text-xs text-slate-500">
        {hint ||
          (isCloudinaryEnabled
            ? tx('JPG, PNG ou WebP de até 10 MB.')
            : tx('O envio de imagens está indisponível no momento.'))}
      </p>
    </div>
  );
};

export default CloudinaryImageField;
