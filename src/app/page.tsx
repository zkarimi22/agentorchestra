"use client";

import { useEffect, useState } from "react";
import { MusicianAgent, createQuickStartOrchestra } from "@/lib/orchestra";
import { strudelEngine } from "@/lib/strudelEngine";
import { LandingScreen } from "@/components/LandingScreen";
import { OrchestraStage } from "@/components/OrchestraStage";
import { DesignOrchestra } from "@/components/DesignOrchestra";

type ViewMode = "landing" | "stage" | "design";

export default function Home() {
  const [view, setView] = useState<ViewMode>("landing");
  const [stageMusicians, setStageMusicians] = useState<MusicianAgent[]>(() =>
    createQuickStartOrchestra()
  );

  // Pre-warm Strudel modules, synths, soundfonts & samples before user clicks Quick Start
  useEffect(() => {
    void strudelEngine.init();
  }, []);

  if (view === "stage") {
    return (
      <OrchestraStage
        initialMusicians={stageMusicians}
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
      onQuickStart={() => {
        void strudelEngine.unlockAudio();
        setStageMusicians(createQuickStartOrchestra());
        setView("stage");
      }}
      onDesignOrchestra={() => setView("design")}
    />
  );
}
