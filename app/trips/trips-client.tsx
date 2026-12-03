"use client";
import { useRouter } from "next/navigation";
import { TripsScreen, type Library } from "@/client/trips-screen";
import type { Trip } from "@/lib/model";

const tripHref = (trip: Trip) => `/?trip=${encodeURIComponent(trip.id)}`;

export default function TripsClient({ initialLibrary }: { initialLibrary?: Library }) {
  const router = useRouter();
  return <TripsScreen initialLibrary={initialLibrary} tripHref={tripHref} onOpen={trip => router.push(tripHref(trip))} />;
}
