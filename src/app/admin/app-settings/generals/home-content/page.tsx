'use client';

import { appSettingsFetch } from '@/lib/app-settings/client';
import { useEffect, useState } from 'react';
import { Field } from '@/components/admin/app-settings/Field';
import { SaveBar } from '@/components/admin/app-settings/SaveBar';
import { fetchSettings, saveSettings } from '@/lib/app-settings/api-client';
import type { HomeSettings } from '@/lib/app-settings/types';

export default function HomePageEditor() {
  const [home, setHome] = useState<HomeSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [previewError, setPreviewError] = useState(false);

  async function load() {
    const s = await fetchSettings();
    setHome({
      ...s.home,
      heroVideoSamples: s.home.heroVideoSamples?.length
        ? s.home.heroVideoSamples.map((v) => ({ ...v }))
        : [],
    });
  }

  useEffect(() => {
    load().catch(() => setMessage('Failed to load settings'));
  }, []);

  async function uploadVideo(file: File) {
    if (!home) return;
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov)$/i.test(file.name)) {
      setMessage('Please choose an MP4, WebM, or MOV video file.');
      return;
    }
    if (file.size > 100 * 1024 * 1024) {
      setMessage('Video is too large (max 100MB). Compress or shorten the clip.');
      return;
    }
    setUploading(true);
    setMessage('');
    try {
      const body = new FormData();
      body.append('file', file);
      body.append('folder', 'hero-video');
      const res = await appSettingsFetch('/api/admin/app-settings/upload/asset', {
        method: 'POST',
        body,
      });
      const json = (await res.json().catch(() => ({}))) as {
        url?: string;
        error?: string;
      };
      if (!res.ok || !json.url) {
        throw new Error(json.error || `Upload failed (${res.status})`);
      }
      const id = `upload-${Date.now()}`;
      const nextHome = {
        ...home,
        heroVideoUrl: json.url,
        heroVideoChosen: true,
        heroVideoSamples: [
          ...home.heroVideoSamples.filter((s) => s.url !== json.url),
          { id, label: file.name || 'Uploaded video', url: json.url },
        ],
      };
      setPreviewError(false);
      setHome(nextHome);
      // Persist immediately so mobile can load the new URL
      await saveSettings({
        home: {
          ...nextHome,
          heroVideoUrl: nextHome.heroVideoUrl.trim(),
          heroVideoChosen: true,
        },
      });
      setMessage(
        `Video uploaded and saved (${Math.round(file.size / 1024)} KB). Preview below — reload the mobile app to see it.`
      );
    } catch (err) {
      setMessage(
        err instanceof Error ? err.message : 'Video upload failed.'
      );
    } finally {
      setUploading(false);
    }
  }

  async function onSave() {
    if (!home) return;
    setSaving(true);
    setMessage('');
    try {
      const trimmedVideo = home.heroVideoUrl.trim();
      await saveSettings({
        home: {
          ...home,
          heroVideoUrl: trimmedVideo,
          heroVideoChosen: Boolean(trimmedVideo && home.heroVideoChosen),
        },
        // Keep English i18n keys in sync with Home editor
        i18n: {
          en: {
            'home.brandPrefix': home.brandPrefix,
            'home.brandAccent': home.brandAccent,
            'home.brandSuffix': home.brandSuffix,
            'home.subtitle': home.subtitle,
            'home.heroHeadline': home.heroHeadline,
            'home.heroCaption': home.heroCaption,
            'home.featuresCta': home.featuresCta,
            'home.signupCta': home.signupCta,
            'home.loginPrompt': home.loginPrompt,
            'home.loginLink': home.loginLink,
            'home.confidenceText': home.confidenceText,
          },
        },
      });
      setMessage('Home content saved (English translations updated).');
    } catch {
      setMessage('Save failed.');
    } finally {
      setSaving(false);
    }
  }

  if (!home) return <p className="text-zinc-400">Loading…</p>;

  const videoUrl = home.heroVideoUrl?.trim() || '';
  const canPreviewVideo =
    Boolean(videoUrl) &&
    (/^https?:\/\//i.test(videoUrl) ||
      videoUrl.startsWith('/uploads/app-settings/') ||
      /\.(mp4|webm|mov|m3u8)(\?|$)/i.test(videoUrl));

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold">Home content</h1>
      <p className="mt-2 text-zinc-400">
        Brand, hero, and CTAs. Edit Why choose me under{' '}
        <span className="text-[#FF7800]">Home / Why choose me</span>. Translate
        other languages under{' '}
        <span className="text-[#FF7800]">Generals / Languages</span>.
      </p>

      <div className="mt-6 grid gap-4">
        <Field
          label="Brand prefix"
          value={home.brandPrefix}
          onChange={(v) => setHome({ ...home, brandPrefix: v })}
        />
        <Field
          label="Brand accent"
          value={home.brandAccent}
          onChange={(v) => setHome({ ...home, brandAccent: v })}
        />
        <Field
          label="Brand suffix"
          value={home.brandSuffix}
          onChange={(v) => setHome({ ...home, brandSuffix: v })}
        />
        <Field
          label="Subtitle"
          value={home.subtitle}
          onChange={(v) => setHome({ ...home, subtitle: v })}
          multiline
        />
        <Field
          label="Hero headline"
          value={home.heroHeadline}
          onChange={(v) => setHome({ ...home, heroHeadline: v })}
        />
        <Field
          label="Hero caption"
          value={home.heroCaption}
          onChange={(v) => setHome({ ...home, heroCaption: v })}
        />
        <Field
          label="Features CTA"
          value={home.featuresCta}
          onChange={(v) => setHome({ ...home, featuresCta: v })}
        />
        <Field
          label="Sign up CTA"
          value={home.signupCta}
          onChange={(v) => setHome({ ...home, signupCta: v })}
        />
        <Field
          label="Login prompt"
          value={home.loginPrompt}
          onChange={(v) => setHome({ ...home, loginPrompt: v })}
        />
        <Field
          label="Login link"
          value={home.loginLink}
          onChange={(v) => setHome({ ...home, loginLink: v })}
        />
        <Field
          label="Confidence text"
          value={home.confidenceText}
          onChange={(v) => setHome({ ...home, confidenceText: v })}
          multiline
        />
        <Field
          label="Hero image URL (fallback)"
          value={home.heroImageUrl}
          onChange={(v) => setHome({ ...home, heroImageUrl: v })}
          hint="Shown only when no hero video is active. Manage pool under Images."
        />
      </div>

      <section className="mt-10 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
        <h2 className="text-xl font-semibold text-white">Hero video</h2>
        <p className="mt-1 text-sm text-zinc-400">
          Preferred hero media. Paste a direct video URL (.mp4 / .webm / .m3u8),
          upload a file, or pick a sample. When a video is chosen, mobile shows
          the video only (not the image). Clear video to fall back to the image.
        </p>
        {videoUrl && home.heroVideoChosen ? (
          <p className="mt-2 rounded-lg border border-[#FF7800]/40 bg-[#FF7800]/10 px-3 py-2 text-xs text-[#FF7800]">
            Video is active. Mobile hero shows this clip only. Clear video to
            show the hero image instead.
          </p>
        ) : null}

        <div className="mt-4">
          <Field
            label="Active video URL"
            value={home.heroVideoUrl}
            onChange={(v) => {
              setPreviewError(false);
              setHome({
                ...home,
                heroVideoUrl: v,
                heroVideoChosen: Boolean(v.trim()),
              });
            }}
            hint="Example: https://…/clip.mp4 or /uploads/app-settings/sample-hero-1.mp4"
          />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="cursor-pointer rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 hover:border-[#FF7800]">
            {uploading ? 'Uploading…' : 'Upload video'}
            <input
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              className="hidden"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadVideo(file);
                e.target.value = '';
              }}
            />
          </label>
          {home.heroVideoUrl ? (
            <button
              type="button"
              onClick={() =>
                setHome({
                  ...home,
                  heroVideoUrl: '',
                  heroVideoChosen: false,
                })
              }
              className="text-xs text-zinc-500 hover:text-red-300"
            >
              Clear video (image only)
            </button>
          ) : null}
        </div>

        <div className="mt-6">
          <p className="text-sm font-medium text-zinc-200">Sample videos</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {home.heroVideoSamples.map((sample) => {
              const selected =
                home.heroVideoChosen && home.heroVideoUrl === sample.url;
              return (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setPreviewError(false);
                    setHome({
                      ...home,
                      heroVideoUrl: sample.url,
                      heroVideoChosen: true,
                    });
                  }}
                  className={`rounded-xl border p-3 text-left transition ${
                    selected
                      ? 'border-[#FF7800] bg-[#FF7800]/10'
                      : 'border-zinc-700 bg-zinc-950/50 hover:border-zinc-500'
                  }`}
                >
                  <p className="text-sm font-medium text-white">
                    {sample.label}
                  </p>
                  <p className="mt-1 truncate text-[11px] text-zinc-500">
                    {sample.url}
                  </p>
                  {selected ? (
                    <p className="mt-2 text-[11px] font-medium text-[#FF7800]">
                      Selected
                    </p>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        {videoUrl ? (
          <div className="mt-4 overflow-hidden rounded-lg border border-zinc-800 bg-black">
            {canPreviewVideo && !previewError ? (
              <video
                key={videoUrl}
                src={videoUrl}
                controls
                playsInline
                preload="metadata"
                autoPlay
                className="max-h-56 w-full object-contain bg-black"
                onLoadedData={() => setPreviewError(false)}
                onError={() => setPreviewError(true)}
              />
            ) : (
              <p className="p-4 text-sm text-red-300">
                Preview failed to load{' '}
                <code className="text-zinc-400">{videoUrl}</code>. Re-upload the
                MP4 (max 100MB) or confirm the file exists under{' '}
                <code className="text-zinc-400">public/uploads/app-settings</code>.
              </p>
            )}
            <p className="border-t border-zinc-800 px-3 py-2 text-[11px] text-zinc-500">
              Active: {videoUrl}
            </p>
          </div>
        ) : null}
      </section>

      <SaveBar
        saving={saving}
        message={message}
        onSave={onSave}
        onReset={() => load()}
      />
    </div>
  );
}
