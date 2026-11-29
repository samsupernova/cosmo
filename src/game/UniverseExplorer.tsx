import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronRight,
  CircleDot,
  Compass,
  Eye,
  EyeOff,
  ImagePlus,
  LockKeyhole,
  Mail,
  MessageCircle,
  Minus,
  Orbit,
  Plus,
  Search,
  Send,
  Sparkles,
  Sun,
  Thermometer,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  CELESTIAL_OBJECTS,
  MAP_SCALES,
  getCelestialObject,
  type CelestialObject,
  type CosmicTone,
  type ScaleId,
} from "./data/catalog";
import { CelestialArtwork } from "./CelestialArtwork";
import { UniverseScene } from "./UniverseScene";
import { PaletteProbe, type CosmicPalette } from "./useCosmicPalette";

const DEFAULT_OBJECT: Record<ScaleId, string> = {
  "solar-system": "earth",
  "milky-way": "crab-nebula",
  "local-group": "andromeda",
  "cosmic-web": "laniakea",
};

const SCALE_ICONS: Record<ScaleId, LucideIcon> = {
  "solar-system": Sun,
  "milky-way": Orbit,
  "local-group": UsersRound,
  "cosmic-web": Sparkles,
};

const TONE_CLASSES: Record<CosmicTone, string> = {
  radiance: "bg-radiance",
  ember: "bg-ember",
  ice: "bg-ice",
  rose: "bg-rose",
  leaf: "bg-leaf",
};

type RoomMessage = {
  id: string;
  author: string;
  initials: string;
  body: string;
  time: string;
  tone: CosmicTone;
  image?: string;
  mine?: boolean;
};

const STARTING_MESSAGES: RoomMessage[] = [
  {
    id: "msg-1",
    author: "Mina Sol",
    initials: "MS",
    body: "I can’t stop thinking about how long this light has been travelling.",
    time: "2 min ago",
    tone: "rose",
  },
  {
    id: "msg-2",
    author: "Solstice",
    initials: "S",
    body: "Every time I come back, I notice something new.",
    time: "Just now",
    tone: "ice",
  },
  {
    id: "msg-3",
    author: "Ari K",
    initials: "AK",
    body: "Found a favourite patch of the sky at last.",
    time: "Just now",
    tone: "ember",
  },
];

function displayNameFromEmail(email: string) {
  const username = email.trim().split("@")[0] ?? "";
  const firstWord = username.split(/[._-]/)[0] ?? "";
  if (!firstWord) return "Wanderer";
  return firstWord.slice(0, 1).toUpperCase() + firstWord.slice(1, 16);
}

function EntryGate({ onEnter }: { onEnter: (name: string) => void }) {
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  function submitEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onEnter(displayNameFromEmail(email));
  }

  return (
    <section className="absolute inset-0 z-20 flex items-center justify-start px-4 pb-8 pt-20 sm:px-8">
      <div className="glass-panel w-full max-w-[430px] rounded-md p-6 sm:p-9">
        <div className="mb-7 flex items-center gap-2 font-mono text-[10px] uppercase text-muted-foreground">
          <span className="size-1.5 rounded-full bg-radiance" />
          A quiet corner of the universe
        </div>
        <h1 className="max-w-[350px] font-display text-[38px] font-semibold leading-[1.07] text-foreground sm:text-[44px]">
          Out here, we’re all stardust.
        </h1>
        <p className="mt-3 max-w-[340px] text-sm leading-6 text-muted-foreground">
          The same ancient light. A million different points of view.
        </p>

        <form className="mt-8 space-y-4" onSubmit={submitEntry}>
          <div className="space-y-2">
            <label className="font-mono text-[10px] uppercase text-muted-foreground" htmlFor="europa-email">
              Email address
            </label>
            <div className="relative">
              <Mail aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="europa-email"
                type="email"
                name="email"
                autoComplete="email"
                placeholder="you@example.com"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="h-12 rounded-md border-border/70 bg-background/35 pl-10 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="font-mono text-[10px] uppercase text-muted-foreground" htmlFor="europa-password">
              Password
            </label>
            <div className="relative">
              <LockKeyhole aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="europa-password"
                type={showPassword ? "text" : "password"}
                name="password"
                autoComplete={creatingAccount ? "new-password" : "current-password"}
                placeholder="Six or more characters"
                minLength={6}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 rounded-md border-border/70 bg-background/35 pl-10 pr-12 text-sm"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={showPassword ? "Hide password" : "Show password"}
                title={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((current) => !current)}
                className="absolute right-1 top-1/2 -translate-y-1/2 text-muted-foreground"
              >
                {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
              </Button>
            </div>
          </div>

          <Button type="submit" size="lg" className="mt-2 h-12 w-full rounded-md font-semibold">
            {creatingAccount ? "Create your account" : "Enter the observatory"}
            <ArrowUpRight aria-hidden="true" />
          </Button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <Button
            type="button"
            variant="link"
            className="h-auto p-0 text-muted-foreground"
            onClick={() => setCreatingAccount((current) => !current)}
          >
            {creatingAccount ? "Already have an account? Sign in" : "New to EUROPA? Make an account"}
          </Button>
          <span className="text-muted-foreground">or</span>
          <Button type="button" variant="link" className="h-auto p-0 text-radiance" onClick={() => onEnter("Wanderer")}>
            Explore as a guest
          </Button>
        </div>

        <div className="mt-7 flex items-center gap-2 border-t border-border/60 pt-4 font-mono text-[9px] uppercase text-muted-foreground">
          <Sparkles aria-hidden="true" className="size-3.5 text-ember" />
          Demo only · no account is created
        </div>
      </div>
    </section>
  );
}

function Header({
  entered,
  explorerName,
  searchTerm,
  searchOpen,
  results,
  onSearchChange,
  onFocusSearch,
  onCloseSearch,
  onSelectObject,
  onToggleSocial,
  socialOpen,
}: {
  entered: boolean;
  explorerName: string;
  searchTerm: string;
  searchOpen: boolean;
  results: CelestialObject[];
  onSearchChange: (value: string) => void;
  onFocusSearch: () => void;
  onCloseSearch: () => void;
  onSelectObject: (id: string) => void;
  onToggleSocial: () => void;
  socialOpen: boolean;
}) {
  return (
    <header className="absolute inset-x-0 top-0 z-30 px-4 pt-4 sm:px-7 sm:pt-6">
      <div className="mx-auto grid max-w-[1540px] grid-cols-[1fr_auto] grid-rows-[auto_auto] items-center gap-x-3 gap-y-3 md:grid-cols-[1fr_minmax(250px,390px)_1fr] md:grid-rows-1">
        <a className="flex w-fit items-center gap-3" href="#observatory" aria-label="EUROPA home">
          <span className="europa-orbit-mark relative grid size-10 shrink-0 place-items-center rounded-full text-radiance">
            <Orbit aria-hidden="true" className="size-5" />
            <span className="absolute size-1 rounded-full bg-ember" />
          </span>
          <span>
            <span className="block font-display text-base font-extrabold leading-5 text-foreground">EUROPA</span>
            <span className="block font-mono text-[9px] uppercase text-muted-foreground">THE LIVING UNIVERSE</span>
          </span>
        </a>

        {entered ? (
          <div className="relative col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1">
            <div className="relative">
              <Search aria-hidden="true" className="absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                aria-label="Search the celestial catalog"
                aria-autocomplete="list"
                placeholder="Find a star, planet or galaxy"
                value={searchTerm}
                onFocus={onFocusSearch}
                onChange={(event) => onSearchChange(event.target.value)}
                className="glass-panel h-11 rounded-md border-border/70 bg-void/85 pl-10 pr-10 text-sm shadow-lg"
              />
              {searchTerm ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute right-1 top-1/2 size-8 -translate-y-1/2 text-muted-foreground"
                  onClick={() => {
                    onSearchChange("");
                    onCloseSearch();
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              ) : null}
            </div>

            {searchOpen && results.length > 0 ? (
              <div
                aria-label="Celestial search results"
                role="listbox"
                className="glass-panel absolute inset-x-0 top-13 z-40 overflow-hidden rounded-md p-1.5"
              >
                {results.map((object) => (
                  <button
                    key={object.id}
                    type="button"
                    role="option"
                    aria-selected="false"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onSelectObject(object.id);
                      onSearchChange("");
                      onCloseSearch();
                    }}
                    className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors hover:bg-accent"
                  >
                    <span className={`size-2 shrink-0 rounded-full ${TONE_CLASSES[object.tone]}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{object.name}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">{object.region}</span>
                    </span>
                    <span className="font-mono text-[9px] uppercase text-muted-foreground">{object.kind}</span>
                    <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
                  </button>
                ))}
              </div>
            ) : null}
            {searchOpen && searchTerm.trim() && results.length === 0 ? (
              <div className="glass-panel absolute inset-x-0 top-13 z-40 rounded-md px-4 py-3 text-sm text-muted-foreground">
                No known objects found for that search.
              </div>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 md:justify-self-end">
          {entered ? (
            <>
              <Button
                type="button"
                variant="ghost"
                aria-pressed={socialOpen}
                onClick={onToggleSocial}
                className={`glass-panel h-10 gap-2 rounded-md px-3 ${socialOpen ? "border-radiance/40 text-radiance" : "text-foreground"}`}
              >
                <MessageCircle aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">The Commons</span>
                <span className="font-mono text-[9px] uppercase text-muted-foreground">demo</span>
              </Button>
              <span
                className="grid size-9 place-items-center rounded-full border border-ember/35 bg-ember/10 font-mono text-xs font-medium text-ember"
                title={`${explorerName} · local visitor`}
                aria-label={`${explorerName}, local visitor`}
              >
                {explorerName.slice(0, 1).toUpperCase()}
              </span>
            </>
          ) : (
            <span className="font-mono text-[10px] uppercase text-muted-foreground">A universe in progress</span>
          )}
        </div>
      </div>
    </header>
  );
}

function ScaleNavigation({ currentScale, onChange }: { currentScale: ScaleId; onChange: (scale: ScaleId) => void }) {
  return (
    <>
      <nav
        aria-label="Cosmic distance"
        className="glass-panel absolute left-6 top-[104px] z-20 hidden w-[168px] rounded-md p-2 sm:block"
      >
        <p className="px-2 pb-2 pt-1 font-mono text-[9px] uppercase text-muted-foreground">Explore by scale</p>
        <div className="space-y-1">
          {MAP_SCALES.map(({ id, label, eyebrow }) => {
            const Icon = SCALE_ICONS[id];
            const active = currentScale === id;

            return (
              <Button
                key={id}
                type="button"
                variant="ghost"
                aria-pressed={active}
                onClick={() => onChange(id)}
                className={`h-auto min-h-11 w-full justify-start gap-2.5 rounded-md px-2.5 py-2 text-left ${
                  active ? "bg-accent text-radiance" : "text-muted-foreground"
                }`}
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold text-foreground">{label}</span>
                  <span className="block truncate font-mono text-[8px] uppercase text-muted-foreground">{eyebrow}</span>
                </span>
              </Button>
            );
          })}
        </div>
        <p className="mt-2 border-t border-border/60 px-2 pt-2 font-mono text-[8px] uppercase text-muted-foreground">
          Map positions are illustrative
        </p>
      </nav>
      <nav
        aria-label="Cosmic distance"
        className="glass-panel absolute inset-x-3 top-[127px] z-20 grid grid-cols-4 gap-1 rounded-md p-1 sm:hidden"
      >
        {MAP_SCALES.map(({ id, label }) => {
          const Icon = SCALE_ICONS[id];
          const active = currentScale === id;
          const mobileLabel: Record<ScaleId, string> = {
            "solar-system": "Solar",
            "milky-way": "Galaxy",
            "local-group": "Group",
            "cosmic-web": "Deep sky",
          };

          return (
            <Button
              key={id}
              type="button"
              variant="ghost"
              aria-label={label}
              aria-pressed={active}
              title={label}
              onClick={() => onChange(id)}
              className={`h-11 min-w-0 flex-col gap-1 rounded-md px-1 text-[9px] ${
                active ? "bg-accent text-radiance" : "text-muted-foreground"
              }`}
            >
              <Icon aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="truncate">{mobileLabel[id]}</span>
            </Button>
          );
        })}
      </nav>
    </>
  );
}

function CatalogPanel({
  object,
  saved,
  onSave,
  onClose,
}: {
  object: CelestialObject;
  saved: boolean;
  onSave: () => void;
  onClose: () => void;
}) {
  return (
    <aside
      aria-label={`${object.name} catalog entry`}
      className="glass-panel absolute bottom-[72px] left-3 z-20 max-h-[42dvh] w-[calc(100vw-24px)] overflow-y-auto rounded-md p-4 sm:bottom-5 sm:left-6 sm:max-h-[min(72dvh,700px)] sm:w-[380px] sm:p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${TONE_CLASSES[object.tone]}`} />
          <p className="truncate font-mono text-[9px] uppercase text-muted-foreground">{object.region}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" aria-label="Close catalog entry" title="Close catalog entry" onClick={onClose} className="size-8 shrink-0">
          <X aria-hidden="true" />
        </Button>
      </div>

      <div className="mt-2 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold leading-tight text-foreground">{object.name}</h2>
          <Badge variant="outline" className="mt-2 rounded-sm border-border/70 px-2 py-0.5 font-mono text-[9px] uppercase text-muted-foreground">
            {object.kind}
          </Badge>
        </div>
        <Button
          type="button"
          variant="ghost"
          aria-pressed={saved}
          onClick={onSave}
          className={`h-9 shrink-0 gap-2 rounded-md px-2.5 text-xs ${saved ? "text-radiance" : "text-muted-foreground"}`}
        >
          {saved ? <Check aria-hidden="true" className="size-4" /> : <Bookmark aria-hidden="true" className="size-4" />}
          {saved ? "Saved" : "Keep note"}
        </Button>
      </div>

      <div className="mt-3 h-[90px] sm:h-[112px]">
        <CelestialArtwork object={object} />
      </div>

      <p className="mt-3 text-xs leading-5 text-foreground/90">{object.introduction}</p>

      <div className="mt-3 grid grid-cols-2 divide-x divide-border/60 border-y border-border/60 py-3">
        <div className="pr-3">
          <p className="font-mono text-[9px] uppercase text-muted-foreground">Distance</p>
          <p className="mt-1 break-words text-xs font-semibold text-foreground">{object.distance}</p>
        </div>
        <div className="pl-3">
          <p className="flex items-center gap-1 font-mono text-[9px] uppercase text-muted-foreground">
            <Thermometer aria-hidden="true" className="size-3" /> Temperature
          </p>
          <p className="mt-1 break-words text-xs font-semibold text-foreground">{object.temperature}</p>
        </div>
      </div>

      <div className="mt-3 space-y-2">
        <p className="text-xs leading-5 text-muted-foreground">{object.description}</p>
        <div className="flex flex-wrap gap-x-1.5 text-[11px] text-muted-foreground">
          <span>{object.detail.label}:</span>
          <span className="text-foreground">{object.detail.value}</span>
          <span aria-hidden="true">·</span>
          <span>{object.atmosphere}</span>
        </div>
      </div>

      <p className="mt-3 border-l border-ember/55 pl-2.5 text-[10px] leading-4 text-muted-foreground">{object.note}</p>
    </aside>
  );
}

function RoomPanel({
  object,
  onClose,
}: {
  object: CelestialObject | undefined;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState(STARTING_MESSAGES);
  const [draft, setDraft] = useState("");
  const [selectedImage, setSelectedImage] = useState<{ name: string; url: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const objectUrls = useRef<string[]>([]);

  useEffect(() => {
    const list = messageListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages]);

  useEffect(
    () => () => {
      for (const url of objectUrls.current) URL.revokeObjectURL(url);
    },
    [],
  );

  function selectImage(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    objectUrls.current.push(url);
    setSelectedImage({ name: file.name, url });
    event.target.value = "";
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body && !selectedImage) return;

    setMessages((current) => [
      ...current,
      {
        id: `local-${Date.now()}`,
        author: "You",
        initials: "Y",
        body,
        time: "Just now",
        tone: "radiance",
        ...(selectedImage ? { image: selectedImage.url } : {}),
        mine: true,
      },
    ]);
    setDraft("");
    setSelectedImage(null);
  }

  return (
    <aside
      aria-label="Local gathering room"
      className="glass-panel absolute inset-x-3 bottom-[70px] top-[102px] z-30 flex flex-col overflow-hidden rounded-md sm:inset-x-auto sm:bottom-5 sm:right-6 sm:top-24 sm:w-[380px]"
    >
      <header className="flex shrink-0 items-center justify-between border-b border-border/60 px-4 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-md border border-radiance/20 bg-radiance/10 text-radiance">
            <UsersRound aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{object?.name ?? "The Milky Way"}</p>
            <p className="font-mono text-[9px] uppercase text-muted-foreground">Sample room · not shared</p>
          </div>
        </div>
        <Button type="button" variant="ghost" size="icon" title="Close room" aria-label="Close room" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </header>

      <div ref={messageListRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="flex justify-center">
          <Badge variant="outline" className="rounded-sm border-border/60 px-2 py-1 font-mono text-[9px] uppercase text-muted-foreground">
            <CircleDot aria-hidden="true" className="mr-1.5 size-3 text-radiance" />
            Around {object?.name ?? "our galaxy"}
          </Badge>
        </div>
        {messages.map((message) => (
          <article key={message.id} className={`flex gap-2.5 ${message.mine ? "flex-row-reverse" : ""}`}>
            <span
              className={`grid size-7 shrink-0 place-items-center rounded-full border font-mono text-[9px] ${
                message.mine
                  ? "border-radiance/30 bg-radiance/10 text-radiance"
                  : message.tone === "rose"
                    ? "border-rose/30 bg-rose/10 text-rose"
                    : message.tone === "ice"
                      ? "border-ice/30 bg-ice/10 text-ice"
                      : "border-ember/30 bg-ember/10 text-ember"
              }`}
              aria-hidden="true"
            >
              {message.initials}
            </span>
            <div className={`max-w-[82%] min-w-0 ${message.mine ? "text-right" : ""}`}>
              <div className={`mb-1 flex items-center gap-2 ${message.mine ? "justify-end" : ""}`}>
                <span className="text-[11px] font-semibold text-foreground">{message.author}</span>
                <span className="font-mono text-[9px] text-muted-foreground">{message.time}</span>
              </div>
              {message.body ? (
                <p className="rounded-md border border-border/55 bg-background/55 px-3 py-2 text-left text-xs leading-5 text-foreground/90">
                  {message.body}
                </p>
              ) : null}
              {message.image ? (
                <img
                  src={message.image}
                  alt="Image shared in this local room"
                  className="mt-2 max-h-40 w-full rounded-md border border-border/60 object-cover"
                />
              ) : null}
            </div>
          </article>
        ))}
      </div>

      <form className="shrink-0 border-t border-border/60 p-3" onSubmit={sendMessage}>
        {selectedImage ? (
          <div className="mb-2 flex items-center gap-2 rounded-md border border-border/60 bg-background/45 p-2">
            <img src={selectedImage.url} alt="Selected for your next message" className="size-10 rounded-sm object-cover" />
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{selectedImage.name}</span>
            <Button type="button" variant="ghost" size="icon" title="Remove image" aria-label="Remove image" onClick={() => setSelectedImage(null)}>
              <X aria-hidden="true" />
            </Button>
          </div>
        ) : null}
        <div className="flex items-center gap-1.5">
          <input ref={fileInputRef} type="file" accept="image/*" className="hidden" aria-label="Choose an image to share" onChange={selectImage} />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            title="Attach an image"
            aria-label="Attach an image"
            onClick={() => fileInputRef.current?.click()}
            className="shrink-0 text-muted-foreground"
          >
            <ImagePlus aria-hidden="true" />
          </Button>
          <Input
            aria-label="Write a room message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Leave a note in the stars"
            maxLength={240}
            className="h-10 min-w-0 flex-1 border-border/55 bg-background/45 text-xs"
          />
          <Button
            type="submit"
            size="icon"
            disabled={!draft.trim() && !selectedImage}
            aria-label="Send message"
            title="Send message"
            className="shrink-0"
          >
            <Send aria-hidden="true" />
          </Button>
        </div>
        <p className="mt-2 text-center font-mono text-[8px] uppercase text-muted-foreground">
          Messages and images stay in this preview
        </p>
      </form>
    </aside>
  );
}

export function UniverseExplorer() {
  const [palette, setPalette] = useState<CosmicPalette | null>(null);
  const [entered, setEntered] = useState(false);
  const [explorerName, setExplorerName] = useState("Wanderer");
  const [currentScale, setCurrentScale] = useState<ScaleId>("milky-way");
  const [selectedId, setSelectedId] = useState<string | null>("crab-nebula");
  const [zoomStep, setZoomStep] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [socialOpen, setSocialOpen] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  const selectedObject = getCelestialObject(selectedId);
  const searchResults = CELESTIAL_OBJECTS.filter(
    (object) =>
      !object.secret &&
      `${object.name} ${object.kind} ${object.region}`.toLowerCase().includes(searchTerm.trim().toLowerCase()),
  ).slice(0, 6);

  function selectObject(id: string) {
    const object = getCelestialObject(id);
    if (!object) return;

    if (!object.scale[currentScale]) {
      const destination = MAP_SCALES.find((mapScale) => Boolean(object.scale[mapScale.id]));
      if (destination) setCurrentScale(destination.id);
      setZoomStep(0);
    }
    setSelectedId(id);
    setSocialOpen(false);
  }

  function changeScale(scale: ScaleId) {
    setCurrentScale(scale);
    setZoomStep(0);
    setSelectedId(DEFAULT_OBJECT[scale]);
    setSocialOpen(false);
  }

  function enterDemo(name: string) {
    setExplorerName(name);
    setEntered(true);
  }

  function toggleSavedObject() {
    if (!selectedId) return;
    setSavedIds((current) =>
      current.includes(selectedId) ? current.filter((id) => id !== selectedId) : [...current, selectedId],
    );
  }

  return (
    <main id="observatory" className="dark europa-shell relative h-dvh min-h-[620px] overflow-hidden selection:bg-accent">
      <PaletteProbe onReady={setPalette} />
      {palette ? (
        <UniverseScene
          scale={currentScale}
          palette={palette}
          selectedId={selectedId}
          zoomStep={zoomStep}
          onSelect={selectObject}
        />
      ) : (
        <div className="absolute inset-0 bg-void" aria-hidden="true" />
      )}
      <div className="europa-grid pointer-events-none absolute inset-0 z-[1] opacity-40" aria-hidden="true" />

      <Header
        entered={entered}
        explorerName={explorerName}
        searchTerm={searchTerm}
        searchOpen={searchOpen}
        results={searchResults}
        onSearchChange={setSearchTerm}
        onFocusSearch={() => setSearchOpen(true)}
        onCloseSearch={() => setSearchOpen(false)}
        onSelectObject={selectObject}
        onToggleSocial={() => setSocialOpen((current) => !current)}
        socialOpen={socialOpen}
      />

      {entered ? (
        <>
          <ScaleNavigation currentScale={currentScale} onChange={changeScale} />

          <div className="absolute bottom-4 right-4 z-20 flex items-center gap-1 rounded-md border border-border/60 bg-void/85 p-1 shadow-xl sm:bottom-6 sm:right-6">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => setZoomStep((current) => Math.max(-4, current - 1))}
              className="size-9 text-muted-foreground"
            >
              <Minus aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Center the view"
              aria-label="Center the view"
              onClick={() => setZoomStep(0)}
              className="size-9 text-radiance"
            >
              <Compass aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => setZoomStep((current) => Math.min(7, current + 1))}
              className="size-9 text-muted-foreground"
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>

          <div className="pointer-events-none absolute bottom-6 left-6 z-10 hidden max-w-[240px] items-center gap-2 font-mono text-[9px] uppercase text-muted-foreground sm:flex">
            <span className="size-1.5 rounded-full bg-ember" />
            {MAP_SCALES.find((item) => item.id === currentScale)?.label ?? "Universe"} · Illustrative map
          </div>

          {selectedObject && !socialOpen ? (
            <CatalogPanel
              object={selectedObject}
              saved={savedIds.includes(selectedObject.id)}
              onSave={toggleSavedObject}
              onClose={() => setSelectedId(null)}
            />
          ) : null}

          {socialOpen ? <RoomPanel object={selectedObject} onClose={() => setSocialOpen(false)} /> : null}
        </>
      ) : (
        <EntryGate onEnter={enterDemo} />
      )}

      {entered ? (
        <span className="pointer-events-none absolute bottom-[69px] right-4 z-10 font-mono text-[8px] uppercase text-muted-foreground sm:hidden">
          <CircleDot aria-hidden="true" className="mr-1 inline size-2 text-radiance" />
          {MAP_SCALES.find((item) => item.id === currentScale)?.label}
        </span>
      ) : null}
    </main>
  );
}