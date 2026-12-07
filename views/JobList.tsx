"use client";

import { ListingGrid } from '@/components/ui/ListingGrid';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyNotice } from '@/components/ui/EmptyNotice';
import Link from "next/link";
import React, { useEffect, useState } from "react";
import { Briefcase, MapPin, Plus } from "lucide-react";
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
import PageHeader from "@/components/navigation/PageHeader";
import CloudinaryImageField from "@/components/forms/CloudinaryImageField";
import ImageGalleryField from "@/components/forms/ImageGalleryField";
import RegionSelector from "@/components/RegionSelector";
import { useActiveRegion } from "@/components/RegionContext";
import type { JobsInitialData } from "@/lib/content-contracts";
import { getUserErrorMessage, sanitizeUserMessage } from '@/lib/user-error';
import { useLanguage } from '@/components/i18n/LanguageProvider';

type Job = {
  id: string;
  title: string;
  company: string;
  description: string;
  employmentType: string;
  locationLabel: string;
  salary?: string | null;
  imageUrl?: string | null;
  galleryUrls: string[];
};
const emptyDraft = {
  title: "",
  company: "",
  description: "",
  employmentType: "Tempo integral",
  locationLabel: "",
  countryCode: "US",
  regionKey: "",
  salary: "",
  contactUrl: "",
  businessId: "",
  imageUrl: "",
  galleryUrls: [] as string[],
};

export default function JobList({ user, initialData }: { user: User; initialData?: JobsInitialData }) {
  const { tx } = useLanguage();
  const { showToast } = useToast();
  const [jobs, setJobs] = useState<Job[]>(initialData?.jobs ?? []);
  const [employmentType, setEmploymentType] = useState("");
  const [location, setLocation] = useState("");
  const [salary, setSalary] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(initialData?.pagination.totalPages ?? 1);
  const [loading, setLoading] = useState(!initialData);
  const initialPageConsumedRef = React.useRef(!!initialData);
  const [modalOpen, setModalOpen] = useState(false);
  const [companyInviteOpen, setCompanyInviteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(emptyDraft);
  const [publishAs, setPublishAs] = useState<'person' | 'business'>('person');
  const [businesses, setBusinesses] = useState<Array<{ id: string; name: string }>>([]);
  const canPublish = Boolean(user.id);
  const activeRegionKey = useActiveRegion() || user.regionKey;

  useEffect(() => {
    void fetch('/api/businesses?mine=1').then((response) => response.ok ? response.json() : null).then((payload) => {
      setBusinesses(Array.isArray(payload?.businesses) ? payload.businesses : []);
    }).catch(() => setBusinesses([]));
  }, []);

  useEffect(() => {
    if (!initialPageConsumedRef.current && initialData && page === 1 && !employmentType && !location && !salary) {
      initialPageConsumedRef.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams({ page: String(page), pageSize: "8" });
      if (activeRegionKey) params.set("region", activeRegionKey);
      if (employmentType) params.set("employmentType", employmentType);
      if (location) params.set("location", location);
      if (salary) params.set("salary", salary);
      try {
        const response = await fetch(`/api/jobs?${params}`, {
          signal: controller.signal,
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        setJobs(payload.jobs || []);
        setTotalPages(Math.max(1, payload.pagination?.totalPages || 1));
      } catch (error) {
        if (!controller.signal.aborted)
          showToast(
            getUserErrorMessage(error, "Não foi possível carregar as vagas."),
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
  }, [employmentType, location, page, salary, showToast, initialData, activeRegionKey]);

  const createJob = async () => {
    setSaving(true);
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...draft,
          galleryUrls: draft.galleryUrls.filter(Boolean),
          businessId: draft.businessId || undefined,
          company: publishAs === 'person' ? draft.company || user.name : draft.company,
        }),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(sanitizeUserMessage(payload?.error, "Não foi possível publicar a vaga."));
      setJobs((current) => [payload.job, ...current]);
      setDraft(emptyDraft);
      setModalOpen(false);
      showToast(tx('Vaga publicada.'), "success");
    } catch (error) {
      showToast(
        getUserErrorMessage(error, "Não foi possível publicar a vaga."),
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ContentColumn size="compact" className="animate-in space-y-5 pb-24 fade-in duration-500">
      <PageHeader title={tx('Vagas')} filters={{
            fields: [
              { type: 'select', id: 'employmentType', label: tx('Tipo de contrato'), options: [{ value: '', label: tx('Todos os contratos') }, ...['Tempo integral', 'Meio período', 'Freelancer'].map((v) => ({ value: v, label: v }))] },
              { type: 'text', id: 'location', label: tx('Localização'), placeholder: tx('Cidade ou bairro') },
              { type: 'text', id: 'salary', label: tx('Faixa salarial'), placeholder: 'Ex.: 3000' },
            ],
            values: { employmentType, location, salary },
            onApply: (values) => {
              setEmploymentType(String(values.employmentType ?? ''));
              setLocation(String(values.location ?? ''));
              setSalary(String(values.salary ?? ''));
              setPage(1);
            },
            onClear: () => {
              setEmploymentType('');
              setLocation('');
              setSalary('');
              setPage(1);
            },
          }} action={
        <Button
          size="sm"
          variant="neutral"
          iconLeft={<Plus size={16} />}
          onClick={() => {
            if (!canPublish) {
              setCompanyInviteOpen(true);
              return;
            }
            setDraft((current) => ({ ...current, regionKey: current.regionKey || user.regionKey || "" }));
            setModalOpen(true);
          }}
        >
          {tx('Criar vaga')}
        </Button>
      } />
      <section className="space-y-3">
        {loading ? (
          <div className="space-y-3" role="status" aria-label={tx('Carregando vagas')} aria-busy="true">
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
        ) : jobs.length ? (
          <ListingGrid variant="row">
          {jobs.map((job) => (
            <Card key={job.id} padded={false} className="overflow-hidden border border-border shadow-xs">
            {job.imageUrl ? <img src={job.imageUrl} alt={'Capa da vaga ' + job.title} className="h-36 w-full object-cover" /> : null}
            <div className="p-4">
            <div className="p-1">
                <h3 className="text-body-sm font-bold">{job.title}</h3>
                <p className="mt-1 flex items-center gap-1 text-caption font-semibold text-brand-500">
                  <Briefcase size={13} /> {job.company}
                </p>
                <p className="mt-2 flex items-center gap-1 text-caption text-muted-foreground">
                  <MapPin size={13} /> {job.locationLabel}
                </p>
                <p className="mt-1 text-sm font-bold">
                  {job.salary || tx('Salário a combinar')}
                </p>
                <Link
                  href={`/jobs/${job.id}`}
                  className={buttonClassName('neutral', 'xs', 'mt-3')}
                >
                  {tx('Ver vaga')}
                </Link>
            </div>
            </div>
            </Card>
          ))}
          </ListingGrid>
        ) : (
          <EmptyNotice
            icon="business"
            title={tx('Nenhuma vaga encontrada')}
            description={tx('Ajuste os filtros ou publique a primeira vaga da sua região.')}
            action={
              <Button
                size="sm"
                iconLeft={<Plus size={16} aria-hidden="true" />}
                onClick={() => {
                  if (!canPublish) {
                    setCompanyInviteOpen(true);
                    return;
                  }
                  setDraft((current) => ({ ...current, regionKey: current.regionKey || user.regionKey || "" }));
                  setModalOpen(true);
                }}
              >
                {tx('Criar vaga')}
              </Button>
            }
          />
        )}
      </section>
      <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      <Modal
        open={companyInviteOpen}
        onClose={() => setCompanyInviteOpen(false)}
        title={tx('Cadastre seu negócio')}
        description={tx('Para publicar como empresa, cadastre primeiro a página profissional do negócio.')}
      >
        <p className="text-body-sm text-muted-foreground">
          {tx('Você também pode publicar diretamente como pessoa pelo botão Criar vaga.')}
        </p>
        <Link
          href="/profile"
          className="mt-5 inline-flex rounded-full bg-brand-500 px-5 py-3 text-sm font-bold text-white"
        >
          {tx('Criar negócio')}
        </Link>
      </Modal>
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={tx('Criar vaga')}
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-1">
            <button type="button" onClick={() => { setPublishAs('person'); setDraft((current) => ({ ...current, businessId: '' })); }} className={`rounded-xl px-3 py-2 text-xs font-bold ${publishAs === 'person' ? 'bg-surface text-brand-600 shadow-sm' : 'text-slate-500'}`}>{tx('Como pessoa')}</button>
            <button type="button" onClick={() => setPublishAs('business')} className={`rounded-xl px-3 py-2 text-xs font-bold ${publishAs === 'business' ? 'bg-surface text-brand-600 shadow-sm' : 'text-slate-500'}`}>{tx('Como empresa')}</button>
          </div>
          {publishAs === 'business' ? businesses.length ? (
            <Select value={draft.businessId} onChange={(event) => setDraft({ ...draft, businessId: event.target.value })}>
              <option value="">{tx('Selecione o negócio')}</option>
              {businesses.map((business) => <option key={business.id} value={business.id}>{business.name}</option>)}
            </Select>
          ) : (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">{tx('Você ainda não possui negócio cadastrado.')} <Link className="font-bold underline" href="/businesses?create=1">{tx('Criar negócio')}</Link></div>
          ) : null}
          <CloudinaryImageField role="cover"
            value={draft.imageUrl}
            onChange={(imageUrl) => setDraft({ ...draft, imageUrl })}
            folder="jobs" cropAspect={4 / 3}
            height={160}
            hint={tx('Adicione uma capa para destacar a vaga.')}
          />
          <ImageGalleryField value={draft.galleryUrls} onChange={(galleryUrls) => setDraft({ ...draft, galleryUrls })} folder="jobs" maxItems={6} hint={tx('Adicione até 6 fotos da vaga, equipe ou ambiente.')} />
          <Input
            placeholder={tx('Título')}
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
          />
          <Input
            placeholder={tx('Empresa')}
            value={draft.company}
            onChange={(e) => setDraft({ ...draft, company: e.target.value })}
            disabled={publishAs === 'business' && Boolean(draft.businessId)}
          />
          <Textarea
            placeholder={tx('Descrição')}
            value={draft.description}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
          <Select
            value={draft.employmentType}
            onChange={(e) =>
              setDraft({ ...draft, employmentType: e.target.value })
            }
          >
            <option>{tx('Tempo integral')}</option>
            <option>{tx('Meio período')}</option>
            <option>{tx('Freelancer')}</option>
          </Select>
          <Input
            placeholder={tx('Localização')}
            value={draft.locationLabel}
            onChange={(e) =>
              setDraft({ ...draft, locationLabel: e.target.value })
            }
          />
          <RegionSelector
            value={draft.regionKey}
            onChange={(region) => setDraft({ ...draft, regionKey: region.key })}
            label={tx('Região')}
            hint={tx('A vaga será exibida para esta região.')}
          />
          <Select value={draft.countryCode} onChange={(event) => setDraft({ ...draft, countryCode: event.target.value })}>
            <option value="US">{tx('Estados Unidos')}</option><option value="BR">{tx('Brasil')}</option><option value="PT">{tx('Portugal')}</option><option value="CA">{tx('Canadá')}</option><option value="GB">{tx('Reino Unido')}</option><option value="IE">{tx('Irlanda')}</option>
          </Select>
          <Input
            placeholder={tx('Salário (ex.: US$ 5.000/mês)')}
            value={draft.salary}
            onChange={(e) => setDraft({ ...draft, salary: e.target.value })}
          />
          <Input
            placeholder={tx('Link ou telefone para contato')}
            value={draft.contactUrl}
            onChange={(e) => setDraft({ ...draft, contactUrl: e.target.value })}
          />
          <Button fullWidth loading={saving} disabled={publishAs === 'business' && (!draft.businessId || businesses.length === 0)} onClick={() => void createJob()}>
            {tx('Publicar vaga')}
          </Button>
        </div>
      </Modal>
    </ContentColumn>
  );
}
