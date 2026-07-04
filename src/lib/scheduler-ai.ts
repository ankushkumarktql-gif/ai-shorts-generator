export interface AISchedulerOptions {
  startDate: string; // YYYY-MM-DD
  customSlots?: string[]; // e.g. ["04:00 AM", "07:00 PM", "11:00 PM"]
  existingScheduledTimes?: string[]; // ISO strings of already scheduled uploads
}

export interface AIScheduledMoment {
  index: number;
  time: Date;
  targetDetails: string;
}

export function calculateAISchedules(
  shortsCount: number,
  options: AISchedulerOptions
): AIScheduledMoment[] {
  // 1. Get custom slots, falling back to defaults if not provided or empty
  const slots = options.customSlots && options.customSlots.length > 0
    ? options.customSlots
    : ["04:00 AM", "07:00 PM", "11:00 PM"];
    
  const parsedSlots = slots.map(parseSlot);
  
  function parseSlot(slotStr: string) {
    const parts = slotStr.trim().split(/\s+/);
    const timeParts = parts[0].split(":");
    let hour = parseInt(timeParts[0]);
    const minute = parseInt(timeParts[1] || "0");
    const isPM = parts[1]?.toUpperCase() === "PM";
    if (isPM && hour < 12) hour += 12;
    if (!isPM && hour === 12) hour = 0;
    return { hour, minute, original: slotStr };
  }

  // 2. Parse existing scheduled times into timestamps rounded to minutes to find conflicts
  const occupiedTimestamps = new Set<number>();
  if (options.existingScheduledTimes) {
    for (const timeStr of options.existingScheduledTimes) {
      const d = new Date(timeStr);
      d.setSeconds(0, 0);
      occupiedTimestamps.add(d.getTime());
    }
  }

  const result: AIScheduledMoment[] = [];
  const chosenTimestamps = new Set<number>();

  // Ensure startDay parses correctly from YYYY-MM-DD local format
  const [year, month, day] = options.startDate.split("-").map(Number);
  const startDay = new Date(year, month - 1, day, 0, 0, 0, 0);
  
  for (let i = 0; i < shortsCount; i++) {
    // Determine the base slot index and day offset for this short
    let baseSlotIdx = 0;
    let baseDayOffset = 0;
    
    if (shortsCount === 1) {
      baseSlotIdx = 0;
      baseDayOffset = 0;
    } else {
      baseSlotIdx = i % parsedSlots.length;
      baseDayOffset = Math.floor(i / parsedSlots.length);
    }
    
    let currentSlotIdx = baseSlotIdx;
    let currentDayOffset = baseDayOffset;
    
    let scheduledDate: Date | null = null;
    let searchCount = 0;
    
    // Loop to find the next available slot chronologically
    while (!scheduledDate && searchCount < 1000) {
      searchCount++;
      const targetDate = new Date(startDay);
      targetDate.setDate(targetDate.getDate() + currentDayOffset);
      
      const slot = parsedSlots[currentSlotIdx];
      targetDate.setHours(slot.hour, slot.minute, 0, 0);
      
      const ts = targetDate.getTime();
      
      const isFuture = ts > Date.now();
      const isOccupied = occupiedTimestamps.has(ts);
      const isChosen = chosenTimestamps.has(ts);
      
      if (isFuture && !isOccupied && !isChosen) {
        scheduledDate = targetDate;
        chosenTimestamps.add(ts);
      } else {
        // Move to the next chronological slot
        currentSlotIdx += 1;
        if (currentSlotIdx >= parsedSlots.length) {
          currentSlotIdx = 0;
          currentDayOffset += 1;
        }
      }
    }
    
    // Fallback: if somehow we loop indefinitely, set to targetDate + 1h
    if (!scheduledDate) {
      scheduledDate = new Date(Date.now() + (i + 1) * 3600 * 1000);
    }
    
    result.push({
      index: i,
      time: scheduledDate,
      targetDetails: `Slot: ${slots[currentSlotIdx % slots.length]}`
    });
  }
  
  return result;
}
