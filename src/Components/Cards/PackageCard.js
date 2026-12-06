import React, {useState} from 'react';
import {TouchableOpacity, View} from 'react-native';
import {AWS_URL} from '@env';
import {CachedImageBackground} from '../Customs/CachedImage';
import styles from './Styles';
import GlobalText from '../Customs/Text';
import Octicons from 'react-native-vector-icons/Octicons';
import COLOR from '../../Services/Constants/COLORS';
import {useFavourite, FAV} from '../../Services/favourites';
import DIMENSIONS from '../../Services/Constants/DIMENSIONS';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useResponsive} from '../../Services/responsive';

const PackageCard = ({data, cardType, onClick, reload}) => {
  const [rating, setRating] = useState(data?.rating_avg_rate || 0);
  // Read-only heart, but sourced from the central store so it cannot drift
  // from what the rest of the app shows.
  const {isFav} = useFavourite(FAV.SITE, data?.id, data);

  // Live, tablet-capped image sizing (replaces module-load halfWidth styles).
  const {width: winW, isTablet, ms} = useResponsive();
  const half = winW / 2;
  const smallImg = {width: Math.min(half - 40, 220), height: Math.min(half - 40, 220)};
  const longImg = {width: Math.min(half - 60, 200), height: Math.min(half - 70, 190)};

  return (
    <TouchableOpacity
      style={
        cardType === 'small'
          ? styles.packageCardSmall
          : // As tall as its photo plus the 5 of padding each side. The
            // stylesheet's height is half the screen less 60 — on a phone the
            // same number, but on a tablet it is ~340 around a 190 photo,
            // leaving a block of empty card under every place.
            [styles.packageCardLong, {height: longImg.height + 10}]
      }
      onPress={() => onClick()}>
      <View
        style={
          cardType === 'small'
            ? [styles.smallPackageImage, smallImg]
            : [styles.smallPackageImageLong, longImg]
        }>
        {data.image || data.gallery?.[0] ? (
          <CachedImageBackground
            source={{
              uri: AWS_URL + (data.image || data.gallery?.[0]?.path),
            }}
            imageStyle={
              cardType === 'small'
                ? [styles.smallPackageImageStyle, smallImg]
                : [styles.smallPackageImageLongStyle, longImg]
            }
            resizeMode="cover"
          />
        ) : (
          <CachedImageBackground
            source={require('../../Assets/Images/no-image.png')}
            // style={cardType == 'small' ? styles.smallPackageImage : styles.placeImage}
            imageStyle={
              cardType == 'small'
                ? [styles.smallPackageImageStyle, smallImg]
                : [styles.smallPackageImageLongStyle, longImg]
            }
            resizeMode="cover"
          />
        )}
      </View>

      {cardType === 'small' && (
        <View style={styles.packageLikeView}>
          <TouchableOpacity
            style={styles.citySmallLikeView}
            // onPress={() => setIsFav(!isFav)}
          >
            <Octicons
              name={isFav ? 'heart-fill' : 'heart'}
              color={isFav ? COLOR.red : COLOR.black}
              size={isTablet ? ms(DIMENSIONS.iconSize) : DIMENSIONS.iconSize}
            />
          </TouchableOpacity>
        </View>
      )}

      <View
        style={
          cardType === 'small'
            ? styles.packageCardContent
            : styles.packageCardContentLong
        }>
        <View>
          <GlobalText
            text={data.name}
            style={cardType === 'small' ? styles.boldText : styles.boldTextLong}
          />
          {cardType === 'small' ? (
            <GlobalText
              text={data?.tag_line || data?.description || ''}
              style={styles.greyText}
            />
          ) : data?.site?.name ? (
            // Only when there is a place to name: a pin beside nothing reads
            // as a broken row. A trip stop carries no parent yet.
            <View
              style={
                cardType === 'small'
                  ? styles.flexRowSmall
                  : styles.flexRowSmallLong
              }>
              <MaterialIcons
                name="location-pin"
                color={COLOR.grey}
                size={isTablet ? ms(DIMENSIONS.smallIcon) : DIMENSIONS.smallIcon}
              />
              <GlobalText text={data.site.name} style={styles.greyTextLong} />
            </View>
          ) : null}
        </View>
        {/* Only a real rating, as the other cards now do: "★ 0" on every
            unrated place said it was rated badly, not that nobody had. */}
        {Number(rating) > 0 && (
          <View
            style={
              cardType === 'small' ? styles.lastContent : styles.lastContentLong
            }>
            <View style={styles.flexRowSmall}>
              <Octicons
                name="star"
                color={COLOR.yellow}
                size={isTablet ? ms(DIMENSIONS.iconSize) : DIMENSIONS.iconSize}
              />
              <GlobalText text={rating} style={{marginLeft: 5}} />
            </View>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

export default PackageCard;
