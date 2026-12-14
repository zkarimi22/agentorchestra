"use client";

import { useEffect, useState } from "react";
import { MusicianAgent, createQuickStartOrchestra } from "@/lib/orchestra";
import {
  getBrowserOpenRouterKey,
  setBrowserOpenRouterKey,
} from "@/lib/openRouterKey";
import { strudelEngine } from "@/lib/strudelEngine";
import { LandingScreen } from "@/components/LandingScreen";
import { OrchestraStage } from "@/components/OrchestraStage";
import { DesignOrchestra } from "@/components/DesignOrchestra";

type ViewMode = "landing" | "stage" | "design";

export default function Home() {
  const [view, setView] = useState<ViewMode>("landing");
  const [openRouterKey, setOpenRouterKey] = useState<string>("");
  const [stageMusicians, setStageMusicians] = useState<MusicianAgent[]>(() =>
    createQuickStartOrchestra()
  );

  // Hydrate browser-local OpenRouter key & preload Strudel JS modules without touching AudioContext
  useEffect(() => {
    const saved = getBrowserOpenRouterKey();
    if (saved) {
      setOpenRouterKey(saved);
    }
    void strudelEngine.preload();
  }, []);

  const handleOpenRouterKeyChange = (nextKey: string) => {
    setOpenRouterKey(nextKey);
    setBrowserOpenRouterKey(nextKey);
  };

  if (view === "stage") {
    return (
      <OrchestraStage
        initialMusicians={stageMusicians}
        openRouterKey={openRouterKey}
        onChangeOpenRouterKey={handleOpenRouterKeyChange}
        onBack={() => setView("landing")}
      />
    );
  }

  if (view === "design") {
    return (
      <DesignOrchestra
        onBack={() => setView("landing")}
        onLaunch={(customRoster) => {
          void strudelEngine.unlockAudio();
          setStageMusicians(customRoster);
          setView("stage");
        }}
      />
    );
  }

  return (
    <LandingScreen
      openRouterKey={openRouterKey}
      onChangeOpenRouterKey={handleOpenRouterKeyChange}
      onQuickStart={() => {
        void strudelEngine.unlockAudio();
        setStageMusicians(createQuickStartOrchestra());
        setView("stage");
      }}
      onDesignOrchestra={() => setView("design")}
    />
  );
}
