import React, {useEffect, useState} from 'react';
import {View, ImageBackground, TouchableOpacity, Share, ActivityIndicator} from 'react-native';
import styles from './Styles';
import Path from '../../Services/Api/BaseUrl';
import GlobalText from '../Customs/Text';
import ComingSoon from '../Common/ComingSoon';
import CategoryArt from '../Common/CategoryArt';
import Octicons from 'react-native-vector-icons/Octicons';
import COLOR from '../../Services/Constants/COLORS';
import {useFavourite, FAV} from '../../Services/favourites';
import DIMENSIONS from '../../Services/Constants/DIMENSIONS';
import StarRating from 'react-native-star-rating-widget';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {comnPost} from '../../Services/Api/CommonServices';
import {useTranslation} from 'react-i18next';
import {placeLink} from '../../Services/deepLinks';
import {AWS_URL} from '@env';
import {createLogger} from '../../Services/Logger';
import {useResponsive} from '../../Services/responsive';

const log = createLogger('CityCard');

const CityCard = ({data, reload, navigation, addComment, onClick}) => {
  // Live, tablet-capped sizing (replaces module-load bannerWidth styles).
  const {width: winW, isTablet, ms} = useResponsive();
  const cardW = Math.min(winW - 40, 420);
  const {t} = useTranslation();

  const [isVisible, setIsVisible] = useState(false);
  // Favourite state is central now — see src/Services/favourites.js. Every
  // other screen showing this item updates with it, and nothing re-fetches.
  const {isFav, pending: favPending, toggle: toggleFav} = useFavourite(
    FAV.SITE,
    data?.id,
    data,
  );
  const [rating, setRating] = useState(data?.rating_avg_rate || 0);
  const [commentCount, setCommentCount] = useState(data?.comment_count || 0);
  const [rate, setRate] = useState(data?.rate?.rate || 0);
  const [cardType, setCardType] = useState(data.category?.code);

  useEffect(() => {
    setRating(data?.rating_avg_rate || 0);
  }, [rate]);

  const onHeartClick = () => {
    // The store handles the optimistic flip, the API call and the rollback.
    toggleFav();
  };

  const onShareClick = async () => {
    try {
      // The town's own page: opens in the app when it is installed, on the
      // website when it is not (a town is a place, see placeLinks.js).
      const link = placeLink(data.id);
      const result = await Share.share({
        message: [
          [data.name, data.tag_line].filter(Boolean).join(' — '),
          t('SITE_DETAIL.SHARE_TEXT'),
          link,
        ].filter(Boolean).join('\n'),
        title: data.name,
      });

      if (result.action === Share.sharedAction) {
        log.debug('Content shared successfully');
      } else if (result.action === Share.dismissedAction) {
        log.debug('Share dismissed');
      }
    } catch (error) {
      log.error('Error sharing content:', error.message);
    }
  };

  const onStarRatingPress = async rate => {
    setRate(rate);
    const placeData = {
      user_id: await AsyncStorage.getItem(t('STORAGE.USER_ID')),
      rateable_type: t('TABLE.SITE'),
      rateable_id: data.id,
      rate,
    };
    comnPost('v2/addUpdateRating', placeData)
      .then(res => {
        AsyncStorage.setItem('isUpdated', 'true');
        reload();
      })
      .catch(err => {});
  };

  return (
    <TouchableOpacity
      style={
        cardType == 'city'
          ? [styles.cityCard, {width: cardW, height: cardW + 20}]
          : [styles.placeCard, {width: cardW, height: cardW / 2 + 100}]
      }
      onPress={() => onClick()}>
      <View style={[styles.cityOverlay, {height: cardW / 1.19}]} />
      {data.image ? (
        <ImageBackground
          source={{uri: AWS_URL + data.image}}
          style={
            cardType == 'city'
              ? [styles.cityImage, {width: cardW}]
              : styles.placeImage
          }
          imageStyle={[styles.cityImageStyle, {height: cardW / 1.19}]}
          resizeMode="cover"
        />
      ) : (
        // No photo → themed category art instead of the generic
        // "image not available" plate.
        <CategoryArt
          categories={data.categories}
          style={[
            cardType == 'city'
              ? [styles.cityImage, {width: cardW}]
              : styles.placeImage,
            styles.cityImageStyle,
            {height: cardW / 1.19},
          ]}
        />
      )}
      <View style={{alignItems: 'flex-end'}}>
        <TouchableOpacity
          style={[styles.cityLikeView, isTablet && {width: ms(35), height: ms(35)}]}
          onPress={() => onHeartClick()}>
          {favPending ? (
            <ActivityIndicator size="small" color={COLOR.red} />
          ) : (
            <Octicons
              name={isFav ? 'heart-fill' : 'heart'}
              color={isFav ? COLOR.red : COLOR.black}
              size={isTablet ? ms(DIMENSIONS.iconSize) : DIMENSIONS.iconSize}
            />
          )}
        </TouchableOpacity>
        <TouchableOpacity style={styles.cityLikeView}>
          <GlobalText text={commentCount} style={styles.commentCount} />
          <Octicons
            name="comment"
            color={COLOR.black}
            size={isTablet ? ms(DIMENSIONS.iconSize) : DIMENSIONS.iconSize}
          />
        </TouchableOpacity>
        <TouchableOpacity style={styles.cityLikeView}>
          {rating > 0 && (
            <GlobalText text={rating.slice(0, 3)} style={styles.avgRating} />
          )}
          <Octicons
            name="star"
            color={COLOR.yellow}
            size={isTablet ? ms(DIMENSIONS.iconSize) : DIMENSIONS.iconSize}
          />
        </TouchableOpacity>
      </View>

      <View
        style={cardType == 'city' ? styles.cityStarView : styles.placeStarView}>
        <StarRating
          rating={rate}
          onChange={onStarRatingPress}
          starSize={17}
          style={styles.starStyle}
        />
      </View>

      <View
        style={
          cardType == 'city'
            ? styles.cityDetailsOverlay
            : styles.placeDetailsOverlay
        }>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
          }}>
          <GlobalText text={data.name} style={styles.cityName} />
          <View>
            <GlobalText text={data.latitude} />
            <GlobalText text={data.longitude} />
          </View>
        </View>
        <View>
          <GlobalText
            text={`${
              data.description != undefined
                ? data.description.slice(0, 80) + '...'
                : ''
            }`}
          />
          <GlobalText text={data.tag_line} style={styles.boldText} />
        </View>
      </View>
      <ComingSoon message={t('COMING_SOON')} visible={isVisible} />
    </TouchableOpacity>
  );
};

export default CityCard;
