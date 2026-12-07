"use client";

import { ListingGrid } from '@/components/ui/ListingGrid';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyNotice } from '@/components/ui/EmptyNotice';
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { Home, MapPin, Plus } from "lucide-react";
import {
  Button,
  buttonClassName,
  Card,
  ContentColumn,
  Input,
  Modal,
  Pagination,
  Select,
  Textarea,
} from "@/components/ui";
import { useToast } from "@/components/feedback/ToastProvider";
import { User } from "@/types";
import CloudinaryImageField from "@/components/forms/CloudinaryImageField";
import ImageGalleryField from "@/components/forms/ImageGalleryField";
import AddressAutocomplete from "@/components/forms/AddressAutocomplete";
import RegionSelector from "@/components/RegionSelector";
import { useActiveRegion } from "@/components/RegionContext";
import PageHeader from "@/components/navigation/PageHeader";
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type Housing = {
  id: string;
  title: string;
  description: string;
  propertyType: string;
  locationLabel: string;
  price: string;
  imageUrl?: string | null;
  galleryUrls: string[];
};
const emptyDraft = {
  title: "",
  description: "",
  propertyType: "Apartamento",
  locationLabel: "",
  regionKey: "",
  price: "",
  imageUrl: "",
  galleryUrls: [] as string[],
  contactUrl: "",
};

export default function HousingList({ user }: { user: User }) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [items, setItems] = useState<Housing[]>([]);
  const [propertyType, setPropertyType] = useState("");
  const [location, setLocation] = useState("");
  const [price, setPrice] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const activeRegionKey = useActiveRegion() || user.regionKey;
  const formatPrice = (value: string) => {
    const amount = Number(value.replace(/[^0-9.,]/g, '').replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) return value || 'Valor a combinar';
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);
  };
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), pageSize: "8" });
      if (activeRegionKey) params.set("region", activeRegionKey);
      if (propertyType) params.set("propertyType", propertyType);
      if (location) params.set("location", location);
      if (price) params.set("price", price);
      try {
        const response = await fetch(`/api/housing?${params}`, {
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        setItems(payload.housing || []);
        setTotalPages(Math.max(1, payload.pagination?.totalPages || 1));
      } catch (error) {
        if (!controller.signal.aborted)
          showToast(
            getUserErrorMessage(error, "Não foi possível carregar moradias."),
            "error",
          );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [location, page, price, propertyType, showToast, activeRegionKey]);
  const createHousing = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/housing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, galleryUrls: draft.galleryUrls.filter(Boolean) }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(sanitizeUserMessage(payload?.error, "Não foi possível publicar."));
      setItems((current) => [payload.housing, ...current]);
      setDraft(emptyDraft);
      setModalOpen(false);
      showToast(tx('Anúncio publicado.'), "success");
    } catch (error) {
      showToast(
        getUserErrorMessage(error, "Não foi possível publicar."),
        "error",
      );
    } finally {
      setSaving(false);
    }
  };
  return (
    <ContentColumn size="compact" className="animate-in space-y-5 pb-24 fade-in duration-500">
      <PageHeader title={tx('Moradia')} filters={{
            fields: [
              { type: 'select', id: 'propertyType', label: tx('Tipo de imóvel'), options: [{ value: '', label: tx('Todos os tipos') }, ...['Apartamento', 'Casa', 'Quarto', 'Republica'].map((v) => ({ value: v, label: v }))] },
              { type: 'text', id: 'location', label: tx('Localização'), placeholder: tx('Cidade ou bairro') },
              { type: 'text', id: 'price', label: tx('Preço'), placeholder: 'Ex.: 1500' },
            ],
            values: { propertyType, location, price },
            onApply: (values) => {
              setPropertyType(String(values.propertyType ?? ''));
              setLocation(String(values.location ?? ''));
              setPrice(String(values.price ?? ''));
              setPage(1);
            },
            onClear: () => {
              setPropertyType('');
              setLocation('');
              setPrice('');
              setPage(1);
            },
          }} action={
        <Button
          size="sm"
          variant="neutral"
          iconLeft={<Plus size={16} />}
          onClick={() => {
            setDraft((current) => ({ ...current, regionKey: current.regionKey || user.regionKey || "" }));
            setModalOpen(true);
          }}
        >
          {tx('Criar anúncio')}
        </Button>
      } />
      <section className="space-y-3">
        {loading ? (
          <div className="space-y-3" role="status" aria-label={tx('Carregando moradias')} aria-busy="true">
            {[0, 1, 2].map((key) => (
              <div key={key} className="overflow-hidden rounded-2xl border border-border bg-surface">
                <Skeleton className="h-28 w-full rounded-none" />
                <div className="space-y-2 p-4">
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length ? (
          <ListingGrid variant="row">
          {items.map((item) => (
            <Card
              key={item.id}
              padded={false}
              className="overflow-hidden border border-border shadow-xs"
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  className="h-44 w-full object-cover"
                  alt={item.title}
                />
              ) : (
                <div className="flex h-44 w-full items-center justify-center bg-slate-100 text-slate-300" aria-hidden>
                  <Home size={40} />
                </div>
              )}
            <div className="p-4">
                <h3 className="text-body-sm font-bold">{item.title}</h3>
                <p className="mt-1 flex items-center gap-1 text-caption text-muted-foreground">
                  <MapPin size={13} /> {item.locationLabel}
                </p>
                <p className="mt-2 font-bold">{formatPrice(item.price)}</p>
                <Link
                  href={`/housing/${item.id}`}
                  className={buttonClassName('neutral', 'xs', 'mt-3')}
                >
                  {tx('Ver detalhes')}
                </Link>
            </div>
            </Card>
          ))}
          </ListingGrid>
        ) : (
          <EmptyNotice
            icon="generic"
            title={tx('Nenhuma moradia encontrada')}
            description={tx('Ajuste os filtros ou publique o primeiro anúncio de moradia da sua região.')}
            action={
              <Button
                size="sm"
                iconLeft={<Plus size={16} aria-hidden="true" />}
                onClick={() => {
                  setDraft((current) => ({ ...current, regionKey: current.regionKey || user.regionKey || "" }));
                  setModalOpen(true);
                }}
              >
                {tx('Criar anúncio')}
              </Button>
            }
          />
        )}
      </section>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={tx('Criar anúncio de moradia')}
      >
        <div className="space-y-3">
          <Input
            placeholder={tx('Título')}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <Textarea
            placeholder={tx('Descrição')}
            value={draft.description}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
          <Select
            value={draft.propertyType}
            onChange={(e) =>
              setDraft({ ...draft, propertyType: e.target.value })
            }
          >
            <option>{tx('Apartamento')}</option>
            <option>{tx('Casa')}</option>
            <option>{tx('Quarto')}</option>
            <option>{tx('República')}</option>
          </Select>
          <AddressAutocomplete
            placeholder={tx('Pesquise cidade, rua ou endereço')}
            value={draft.locationLabel}
            onChange={(locationLabel) => setDraft({ ...draft, locationLabel })}
          />
          <RegionSelector
            value={draft.regionKey}
            onChange={(region) => setDraft({ ...draft, regionKey: region.key })}
            label={tx('Região')}
            hint={tx('O anúncio será exibido para esta região.')}
          />
          <Input
            placeholder={tx('Preço')}
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          />
          <CloudinaryImageField role="adPhoto"
            value={draft.imageUrl}
            onChange={(imageUrl) => setDraft({ ...draft, imageUrl })}
            folder="housing" cropAspect={4 / 3}
            height={180}
            hint={tx('Clique na área para selecionar a foto do anúncio.')}
          />
          <ImageGalleryField value={draft.galleryUrls} onChange={(galleryUrls) => setDraft({ ...draft, galleryUrls })} folder="housing" maxItems={6} hint={tx('Adicione até 6 fotos dos ambientes da moradia.')} />
          <Input
            placeholder={tx('Link de contato')}
            value={draft.contactUrl}
            onChange={(e) => setDraft({ ...draft, contactUrl: e.target.value })}
          />
          <Button
            fullWidth
            loading={saving}
            onClick={() => void createHousing()}
          >
            {tx('Publicar anúncio')}
          </Button>
        </div>
      </Modal>
    </ContentColumn>
  );
}
