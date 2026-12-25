import { lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { armSound, type Surface } from "./lib/sound.ts";
import { BrowserRouter, Route, Routes, Link, useLocation } from "react-router";
import { initialize } from "./lib/client.ts";
import { LocaleProvider } from "./lib/i18n.tsx";
import { ErrorNotice, Brand, LoadingNotice } from "./ui/components.tsx";
import { Consent } from "./ui/Consent.tsx";
import { CrashBoundary } from "./ui/CrashBoundary.tsx";
import { HelpHost } from "./features/help/HelpLink.tsx";
const OrganizerGate = lazy(() =>
  import("./features/Organizer.tsx").then((m) => ({
    default: m.OrganizerGate,
  })),
);
const Login = lazy(() =>
  import("./features/Organizer.tsx").then((m) => ({ default: m.Login })),
);

const Join = lazy(() =>
  import("./features/Participant.tsx").then((m) => ({ default: m.Join })),
);

const Landing = lazy(() => import("./features/Landing.tsx"));
const info = () => import("./features/marketing/InfoPages.tsx");
const About = lazy(() => info().then((m) => ({ default: m.About })));
const Contact = lazy(() => info().then((m) => ({ default: m.Contact })));
const LegalNotice = lazy(() =>
  info().then((m) => ({ default: m.LegalNotice })),
);
const Privacy = lazy(() => info().then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => info().then((m) => ({ default: m.Terms })));
const product = () => import("./features/marketing/ProductPages.tsx");
const HowItWorks = lazy(() =>
  product().then((m) => ({ default: m.HowItWorks })),
);
const UseCases = lazy(() => product().then((m) => ({ default: m.UseCases })));
const Questions = lazy(() => product().then((m) => ({ default: m.Questions })));
const HelpCenter = lazy(() => import("./features/help/HelpCenter.tsx"));
const space = () => import("./features/organizer-space/pages.ts");
const Overview = lazy(() => space().then((m) => ({ default: m.Overview })));
const Activities = lazy(() => space().then((m) => ({ default: m.Activities })));
const Archives = lazy(() => space().then((m) => ({ default: m.Archives })));
const Games = lazy(() => space().then((m) => ({ default: m.Games })));
const Templates = lazy(() => space().then((m) => ({ default: m.Templates })));
const MediaLibrary = lazy(() =>
  space().then((m) => ({ default: m.MediaLibrary })),
);
const Journal = lazy(() => space().then((m) => ({ default: m.Journal })));
const Team = lazy(() => space().then((m) => ({ default: m.Team })));
const Profile = lazy(() => space().then((m) => ({ default: m.Profile })));
const Admin = lazy(() => import("./features/Admin.tsx"));
const ActivityEditor = lazy(() => import("./features/ActivityEditor.tsx"));
const SessionControl = lazy(() => import("./features/SessionControl.tsx"));
const Participant = lazy(() => import("./features/Participant.tsx"));
const Projection = lazy(() => import("./features/Projection.tsx"));
const QuizEditor = lazy(() => import("./features/QuizEditor.tsx"));
const LiveEditor = lazy(() => import("./features/LiveEditor.tsx"));
const QuizPreparation = lazy(() =>
  import("./features/QuizEditor.tsx").then((m) => ({
    default: m.QuizPreparation,
  })),
);
const PreviewFrame = lazy(
  () => import("./features/quiz-editor/PreviewFrame.tsx"),
);
const QuizJoin = lazy(() => import("./features/quiz-play/QuizJoin.tsx"));
const QuizPlay = lazy(() => import("./features/quiz-play/QuizPlay.tsx"));
const QuizControl = lazy(
  () => import("./features/quiz-control/QuizControl.tsx"),
);
const QuizProjection = lazy(
  () => import("./features/quiz-projection/QuizProjection.tsx"),
);
export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<unknown>();
  useEffect(() => {
    initialize()
      .then(() => setReady(true))
      .catch(setError);
  }, []);
  return (
    <LocaleProvider>
      <BrowserRouter>
        {error ? (
          <div className="center-page">
            <Brand />
            <ErrorNotice error={error} retry={() => location.reload()} />
          </div>
        ) : !ready ? (
          <LoadingNotice />
        ) : (
          <ScreenBoundary>
            <Suspense fallback={<LoadingNotice />}>
              <SoundByRoute />
              <Routes>
                <Route path="/" element={<Landing />} />
                <Route path="/login" element={<Login />} />
                <Route path="/fonctionnement" element={<HowItWorks />} />
                <Route path="/cas-d-utilisation" element={<UseCases />} />
                <Route path="/questions" element={<Questions />} />
                <Route path="/aide/:article?" element={<HelpCenter />} />
                <Route path="/a-propos" element={<About />} />
                <Route path="/contact" element={<Contact />} />
                <Route path="/mentions-legales" element={<LegalNotice />} />
                <Route path="/confidentialite" element={<Privacy />} />
                <Route path="/conditions" element={<Terms />} />
                <Route path="/app/apercu" element={<PreviewFrame />} />
                <Route
                  path="/app"
                  element={
                    <OrganizerGate>
                      <Overview />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/activites"
                  element={
                    <OrganizerGate>
                      <Activities />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/archives"
                  element={
                    <OrganizerGate>
                      <Archives />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/parties"
                  element={
                    <OrganizerGate>
                      <Games />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/mediatheque"
                  element={
                    <OrganizerGate>
                      <MediaLibrary />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/modeles"
                  element={
                    <OrganizerGate>
                      <Templates />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/journal"
                  element={
                    <OrganizerGate>
                      <Journal />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/equipe"
                  element={
                    <OrganizerGate>
                      <Team />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/profil"
                  element={
                    <OrganizerGate>
                      <Profile />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/admin"
                  element={
                    <OrganizerGate>
                      <Admin />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/new"
                  element={
                    <OrganizerGate>
                      <ActivityEditor />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/edit/:id"
                  element={
                    <OrganizerGate>
                      <ActivityEditor />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/session/:key"
                  element={
                    <OrganizerGate>
                      <SessionControl />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/quiz/new"
                  element={
                    <OrganizerGate>
                      <QuizEditor />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/quiz/edit/:id"
                  element={
                    <OrganizerGate>
                      <QuizEditor />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/nuage/new"
                  element={
                    <OrganizerGate>
                      <LiveEditor kind="wordcloud" />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/nuage/edit/:id"
                  element={
                    <OrganizerGate>
                      <LiveEditor kind="wordcloud" />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/sondage/new"
                  element={
                    <OrganizerGate>
                      <LiveEditor kind="poll" />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/sondage/edit/:id"
                  element={
                    <OrganizerGate>
                      <LiveEditor kind="poll" />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/quiz/prepare/:key"
                  element={
                    <OrganizerGate>
                      <QuizPreparation />
                    </OrganizerGate>
                  }
                />
                <Route
                  path="/app/quiz/session/:key"
                  element={
                    <OrganizerGate>
                      <QuizControl />
                    </OrganizerGate>
                  }
                />
                <Route path="/quiz/join/:code?" element={<QuizJoin />} />
                <Route path="/quiz/play/:key" element={<QuizPlay />} />
                <Route path="/quiz/screen/:key" element={<QuizProjection />} />
                <Route path="/join/:code?" element={<Join />} />
                <Route path="/play/:key" element={<Participant />} />
                <Route path="/screen/:key" element={<Projection />} />
                <Route
                  path="*"
                  element={
                    <div className="center-page">
                      <Brand />
                      <h1>404</h1>
                      <Link to="/">Joumble</Link>
                    </div>
                  }
                />
              </Routes>
            </Suspense>
          </ScreenBoundary>
        )}
        <HelpHost />
        <Consent />
      </BrowserRouter>
    </LocaleProvider>
  );
}

/** A failing screen shows a message; another address starts afresh. */
function ScreenBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <CrashBoundary address={pathname}>{children}</CrashBoundary>;
}

/** Every screen arms its own sounds: phones, the room's screen, everything else. */
function SoundByRoute() {
  const { pathname } = useLocation();
  const surface: Surface = /^\/(quiz\/)?screen\//.test(pathname)
    ? "projection"
    : /^\/(join|play|quiz\/join|quiz\/play)(\/|$)/.test(pathname)
      ? "player"
      : "organizer";
  useEffect(() => armSound(surface), [surface]);
  return null;
}
