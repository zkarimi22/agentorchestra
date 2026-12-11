"use client";

import { useState } from "react";
import { MusicianAgent, createQuickStartOrchestra } from "@/lib/orchestra";
import { LandingScreen } from "@/components/LandingScreen";
import { OrchestraStage } from "@/components/OrchestraStage";
import { DesignOrchestra } from "@/components/DesignOrchestra";

type ViewMode = "landing" | "stage" | "design";

export default function Home() {
  const [view, setView] = useState<ViewMode>("landing");
  const [stageMusicians, setStageMusicians] = useState<MusicianAgent[]>(() =>
    createQuickStartOrchestra()
  );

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
          setStageMusicians(customRoster);
          setView("stage");
        }}
      />
    );
  }

  return (
    <LandingScreen
      onQuickStart={() => {
        setStageMusicians(createQuickStartOrchestra());
        setView("stage");
      }}
      onDesignOrchestra={() => setView("design")}
    />
  );
}
