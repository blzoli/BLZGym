import { useState } from 'react';

import ProgressBody from '@/components/progress-body';
import { Screen } from '@/components/workout-ui';

export default function Body() {
  const [date, setDate] = useState(() => new Date());

  return (
    <Screen title="Body">
      <ProgressBody date={date} onDateChange={setDate} />
    </Screen>
  );
}
