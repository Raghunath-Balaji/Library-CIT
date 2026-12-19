import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Modal,
  Pressable,
  ActivityIndicator,
  Platform
} from 'react-native';
import Svg, { Path } from 'react-native-svg';

interface BookReviewModalProps {
  visible: boolean;
  bookTitle: string;
  initialRating: number;
  initialComment?: string;
  isSubmitting?: boolean;
  onSubmit: (rating: number, comment: string) => void;
  onClose: () => void;
}

const StarIcon: React.FC<{ filled: boolean; size?: number }> = ({ filled, size = 26 }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill={filled ? '#f59e0b' : 'none'}>
    <Path
      d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
      stroke={filled ? '#f59e0b' : '#d4d4d8'}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const BookReviewModal: React.FC<BookReviewModalProps> = ({
  visible,
  bookTitle,
  initialRating,
  isSubmitting = false,
  onSubmit,
  onClose
}) => {
  const [rating, setRating] = useState(initialRating || 5);

  useEffect(() => {
    if (visible) {
      setRating(initialRating || 5);
    }
  }, [visible, initialRating]);

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent={true}
      onRequestClose={onClose}
    >
      <Pressable
        onPress={onClose}
        style={
          Platform.OS === 'web'
            ? ({ backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)' } as any)
            : undefined
        }
        className="flex-1 bg-zinc-950/55 items-center justify-center px-5"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-sm bg-white rounded-xl p-5"
        >
          <Text className="text-base font-extrabold text-zinc-950 tracking-tight mb-1" numberOfLines={2}>
            {bookTitle}
          </Text>
          <Text className="text-xs text-zinc-500 mb-4">
            Tap a star to rate this book
          </Text>

          <View className="flex-row items-center justify-between mb-5">
            <View className="flex-row items-center">
              {[1, 2, 3, 4, 5].map((star) => (
                <Pressable
                  key={star}
                  onPress={() => setRating(star)}
                  hitSlop={6}
                  className="mr-2"
                >
                  <StarIcon filled={star <= rating} size={26} />
                </Pressable>
              ))}
            </View>
            <Text className="text-xs font-bold text-zinc-600">
              {rating} / 5
            </Text>
          </View>

          <Pressable
            onPress={() => onSubmit(rating, '')}
            disabled={isSubmitting}
            style={({ pressed }) => [{ opacity: pressed ? 0.8 : 1 }]}
            className="w-full py-3 rounded-xl bg-zinc-950 items-center justify-center"
          >
            {isSubmitting ? (
              <ActivityIndicator size="small" color="#ffffff" />
            ) : (
              <Text className="text-xs font-bold text-white uppercase tracking-wider">
                Submit Rating
              </Text>
            )}
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};
