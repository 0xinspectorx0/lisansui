import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ThemeColors } from '../lib/theme';
import { TestResult } from '../lib/types';
import { resultLabelPositions, resultSkewDegrees, testResultDistribution } from '../lib/testResultColors';

/** A clipped, proportional background. Skewed overlays give the boundaries a / cut. */
export const TestResultDecoration: React.FC<{ result: TestResult; colors: ThemeColors }> = ({ result, colors }) => {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const { width, height } = size;
  const { segments, counts, total } = testResultDistribution(result.correct, result.wrong, result.blank);
  // Opaque colors prevent a later translucent slice from mixing with the earlier one.
  const fills = colors.isDark ? ['#193A30', '#41282F', '#303A49'] : ['#E5F6ED', '#FCEBEC', '#EDEFF3'];
  const ink = [colors.success, colors.danger, colors.textSecondary];
  const first = segments.findIndex(segment => segment.count > 0);
  const positions = resultLabelPositions(width, segments);
  const labelWidth = Math.min(38, Math.floor(width / 3));
  const skew = resultSkewDegrees(width, height, segments);

  return (
    <View
      pointerEvents="none"
      accessible={false}
      onLayout={event => {
        const { width: nextWidth, height: nextHeight } = event.nativeEvent.layout;
        setSize(previous => previous.width === nextWidth && previous.height === nextHeight
          ? previous : { width: nextWidth, height: nextHeight });
      }}
      style={[styles.container, { backgroundColor: total ? fills[first] : fills[2] }]}
    >
      {segments.map((segment, index) => index > first && segment.count > 0 && (
        <View
          key={index}
          style={[styles.slice, { left: `${segment.start * 100}%`, backgroundColor: fills[index], transform: [{ skewX: `${-skew}deg` }] }]}
        />
      ))}
      {positions.map((left, index) => (
        <View key={index} style={[styles.label, { left, width: labelWidth, backgroundColor: fills[index] }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.labelText, { color: ink[index] }]}>
            {counts[index]}{['D', 'Y', 'B'][index]}
          </Text>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  slice: { position: 'absolute', top: 0, bottom: 0, width: '200%' },
  label: { position: 'absolute', bottom: 8, borderRadius: 6, paddingVertical: 2, alignItems: 'center' },
  labelText: { fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
