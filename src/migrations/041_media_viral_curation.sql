-- Viral has its own manual slots; legacy editor selections keep their meaning.
ALTER TABLE category_editorial_slots DROP CONSTRAINT category_editorial_slots_slot_check;
ALTER TABLE category_editorial_slots ADD CONSTRAINT category_editorial_slots_slot_check
  CHECK (slot IN ('lead','supporting','editors','viral'));
ALTER TABLE category_editorial_slots ADD CONSTRAINT category_editorial_viral_position
  CHECK (slot<>'viral' OR position<=3);
